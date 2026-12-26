import type {
  Courseware,
  LessonCourseware,
  LessonSlide,
  LessonSlideElement,
} from "@/types";
import { renderMathHtml } from "@/lib/math-html";
import {
  parseMathLabExperiment,
  serializeMathLabExperiment,
} from "@/lib/math-lab-material";

export interface OfflineCoursewareExportResult {
  fileName: string;
  warnings: string[];
}

interface PreparedOfflineCourseware {
  title: string;
  slides: LessonSlide[];
}

function safeFileStem(value: string): string {
  return Array.from(value.trim() || "未命名课件")
    .map((character) => character.charCodeAt(0) < 32 ? "_" : character)
    .join("")
    .replace(/[\\/:*?"<>|]/g, "_")
    .replace(/[. ]+$/g, "")
    .slice(0, 100) || "未命名课件";
}

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function safeJsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error || new Error("资源读取失败"));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(blob);
  });
}

function isInlineDataUrl(value: string): boolean {
  return /^data:/i.test(value);
}

function isFetchableAssetUrl(value: string): boolean {
  return /^(?:https?:\/\/|blob:|\/|\.\/|\.\.\/)/i.test(value);
}

function displayAssetName(value: string): string {
  try {
    const url = new URL(value, window.location.href);
    return decodeURIComponent(url.pathname.split("/").pop() || url.pathname || value);
  } catch {
    return value;
  }
}

function coursewareAsOfflineLesson(courseware: Courseware): LessonCourseware {
  const slide: LessonSlide = courseware.fileUrl
    ? {
        id: `offline-courseware-${courseware.id}`,
        type: "courseware",
        title: courseware.title,
        content: courseware.content,
        coursewareType: courseware.type,
        fileUrl: courseware.fileUrl,
        fileName: courseware.fileName,
        onlineAccessToken: courseware.onlineAccessToken,
        editorUrl: courseware.editorUrl,
        openInWps: courseware.type === "ppt",
        elements: [],
      }
    : {
        id: `offline-courseware-${courseware.id}`,
        type: "knowledge",
        title: courseware.title,
        content: courseware.content || courseware.description || "该课件暂无可离线展示的文件内容。",
        relatedQuestionIds: [],
        askableStudentIds: [],
      };

  return {
    id: `offline-${courseware.id}`,
    teacherId: courseware.teacherId,
    schoolId: courseware.schoolId,
    title: courseware.title,
    description: courseware.description,
    chapterIds: [...courseware.chapterIds],
    knowledgePointIds: [...courseware.knowledgePointIds],
    grade: courseware.grade,
    schoolYear: courseware.schoolYear,
    semester: courseware.semester,
    sourceType: "courseware",
    sourceId: courseware.id,
    sourceTitle: courseware.title,
    libraryCoursewareId: courseware.id,
    slides: [slide],
    classIds: [],
    status: "draft",
    lifecycleStatus: "active",
    createdAt: courseware.createdAt,
    updatedAt: courseware.updatedAt,
  };
}

export function offlineLessonFromLibraryCourseware(courseware: Courseware): LessonCourseware {
  return coursewareAsOfflineLesson(courseware);
}

async function prepareOfflineCourseware(
  courseware: LessonCourseware,
): Promise<{ courseware: PreparedOfflineCourseware; warnings: string[] }> {
  const warnings: string[] = [];
  const assetCache = new Map<string, Promise<string>>();

  const inlineAsset = async (source: string | undefined): Promise<string | undefined> => {
    if (!source || isInlineDataUrl(source)) return source;
    if (!isFetchableAssetUrl(source)) {
      warnings.push(`未打包外部资源：${source}`);
      return source;
    }

    let pending = assetCache.get(source);
    if (!pending) {
      pending = (async () => {
        try {
          const absolute = new URL(source, window.location.href);
          const response = await fetch(absolute.href, {
            credentials: absolute.origin === window.location.origin ? "include" : "omit",
          });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          return await blobToDataUrl(await response.blob());
        } catch (error) {
          const detail = error instanceof Error ? error.message : String(error);
          warnings.push(`资源“${displayAssetName(source)}”未能打包（${detail}）`);
          return source;
        }
      })();
      assetCache.set(source, pending);
    }
    return pending;
  };

  const renderRichText = async (value: string | undefined): Promise<string | undefined> => {
    if (!value) return value;
    const template = document.createElement("template");
    template.innerHTML = renderMathHtml(value);
    const images = Array.from(template.content.querySelectorAll<HTMLImageElement>("img[src]"));
    await Promise.all(images.map(async (image) => {
      const source = image.getAttribute("src");
      if (!source) return;
      image.src = await inlineAsset(source) || source;
      image.removeAttribute("loading");
    }));
    return template.innerHTML;
  };

  const prepareElement = async (element: LessonSlideElement): Promise<LessonSlideElement> => {
    if (element.kind === "text") {
      return {
        ...element,
        content: await renderRichText(element.content) || "",
      };
    }
    if (element.kind === "mathLab") {
      const snapshot = parseMathLabExperiment(element.content);
      return { ...element, content: snapshot ? serializeMathLabExperiment(snapshot) : element.content };
    }
    return {
      ...element,
      src: await inlineAsset(element.src) || element.src,
    };
  };

  const slides = await Promise.all(courseware.slides.map(async (slide): Promise<LessonSlide> => {
    const questionSnapshot = slide.questionSnapshot
      ? {
          ...slide.questionSnapshot,
          stem: await renderRichText(slide.questionSnapshot.stem) || "",
          options: slide.questionSnapshot.options
            ? await Promise.all(slide.questionSnapshot.options.map(async (option) => await renderRichText(option) || ""))
            : undefined,
          answer: await renderRichText(slide.questionSnapshot.answer) || "",
          analysis: await renderRichText(slide.questionSnapshot.analysis) || "",
          summary: await renderRichText(slide.questionSnapshot.summary),
          board: await renderRichText(slide.questionSnapshot.board),
          boardImages: slide.questionSnapshot.boardImages
            ? await Promise.all(slide.questionSnapshot.boardImages.map(async (source) => await inlineAsset(source) || source))
            : undefined,
          explanationVideo: slide.questionSnapshot.explanationVideo
            ? {
                ...slide.questionSnapshot.explanationVideo,
                fileUrl: await inlineAsset(slide.questionSnapshot.explanationVideo.fileUrl),
              }
            : slide.questionSnapshot.explanationVideo,
        }
      : undefined;

    return {
      ...slide,
      title: await renderRichText(slide.title) || "",
      content: await renderRichText(slide.content),
      fileUrl: await inlineAsset(slide.fileUrl),
      questionSnapshot,
      elements: slide.elements
        ? await Promise.all(slide.elements.map(prepareElement))
        : undefined,
    };
  }));

  return {
    courseware: {
      title: courseware.title,
      slides,
    },
    warnings: Array.from(new Set(warnings)),
  };
}

export async function buildOfflineLessonCoursewareHtml(
  courseware: LessonCourseware,
): Promise<{ html: string; warnings: string[] }> {
  const prepared = await prepareOfflineCourseware(courseware);
  const data = safeJsonForScript(prepared.courseware);
  const title = escapeHtmlText(courseware.title || "脱机课件");

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="color-scheme" content="dark">
<title>${title} · 研题台 · ItemLab 脱机课件</title>
<style>
*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#eef1f5;color:#18212f;font-family:"Microsoft YaHei","PingFang SC",system-ui,sans-serif}button,input,select{font:inherit}.app{height:100%;display:grid;grid-template-rows:50px minmax(0,1fr) 64px}.topbar,.bottombar{display:flex;align-items:center;gap:8px;padding:7px 12px;background:rgba(255,255,255,.96);border-color:#d8dee8;z-index:30;box-shadow:0 1px 10px rgba(15,23,42,.08)}.topbar{border-bottom:1px solid #d8dee8}.bottombar{border-top:1px solid #d8dee8;justify-content:center;overflow:visible}.brand{font-weight:800;white-space:nowrap;color:#111827}.title{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#475569}.spacer{flex:1}.stage-shell{min-height:0;display:flex;position:relative}.sidebar{width:220px;min-width:220px;overflow:auto;border-right:1px solid #d8dee8;background:#f8fafc;padding:10px;transition:.18s;z-index:18}.sidebar.hidden{display:none}.thumb{display:block;width:100%;text-align:left;background:#fff;color:#475569;border:1px solid #e2e8f0;border-radius:10px;padding:9px 10px;margin-bottom:8px;cursor:pointer}.thumb:hover{border-color:#d6aa4b}.thumb.active{border-color:#d6aa4b;background:#fff8e7;color:#111827;box-shadow:0 0 0 1px #d6aa4b inset}.thumb-number{font-size:11px;color:#94a3b8}.thumb-title{margin-top:3px;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.stage{min-width:0;min-height:0;flex:1;display:flex;align-items:center;justify-content:center;padding:18px;position:relative;overflow:hidden}.slide{position:relative;width:min(100%,calc((100vh - 164px)*16/9));aspect-ratio:16/9;background:#fffef8;color:#111827;overflow:hidden;box-shadow:0 16px 50px rgba(15,23,42,.18)}.layer{position:absolute;inset:0}.element{position:absolute;overflow:hidden}.element.selected{outline:2px solid #d6aa4b;outline-offset:2px}.element.text{white-space:pre-wrap;line-height:1.45}.element.text a{color:#a16207}.element img,.element video{width:100%;height:100%;object-fit:contain}.element audio{width:100%}.rich img{max-width:100%;max-height:100%;object-fit:contain}.rich table{border-collapse:collapse;max-width:100%}.rich td,.rich th{border:1px solid #94a3b8;padding:.25em .45em}.katex-html{display:none!important}.katex-mathml{display:inline!important}.katex-formula-block .katex-mathml{display:block!important;text-align:center;margin:.35em 0}.courseware-file{position:absolute;inset:7%;border:1px solid #d7dce6;border-radius:18px;background:white;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:28px;gap:16px}.courseware-file iframe,.courseware-file img,.courseware-file video{width:100%;height:100%;border:0;object-fit:contain}.file-actions{display:flex;gap:10px;flex-wrap:wrap;justify-content:center}.action,.tool{border:1px solid #d8dee8;background:#fff;color:#334155;border-radius:9px;padding:7px 10px;cursor:pointer;white-space:nowrap}.action:hover,.tool:hover{border-color:#d6aa4b;background:#fff8e7}.action.active,.tool.active{border-color:#d6aa4b;background:#fff1c9;color:#111827;box-shadow:0 0 0 1px #d6aa4b inset}.action:disabled,.tool:disabled{opacity:.4;cursor:not-allowed}.page{min-width:72px;text-align:center;color:#64748b}.answer-controls,.drawing-tools,.tool-group{display:flex;align-items:center;gap:5px}.separator{width:1px;height:30px;background:#d8dee8;margin:0 2px}.annotation{position:absolute;inset:0;z-index:8;touch-action:none;pointer-events:none}.annotation.enabled{pointer-events:auto;cursor:crosshair}.empty{color:#94a3b8;text-align:center;padding:40px}.mathlab-dock{position:absolute;left:6px;top:50%;transform:translateY(-50%);z-index:95;display:none;flex-direction:column;align-items:center;gap:4px;width:44px;padding:4px;border-radius:12px;border:1px solid rgba(255,255,255,.6);background:rgba(255,255,255,.95);box-shadow:0 20px 50px rgba(15,23,42,.25)}.offline-badge{font-size:11px;color:#8a6518;border:1px solid #d6aa4b;border-radius:999px;padding:3px 8px;background:#fff8e7}.preset-wrap,.popup-wrap{position:relative}.swatch{display:inline-block;width:12px;height:12px;border-radius:999px;border:1px solid rgba(15,23,42,.18);vertical-align:-1px;margin-right:5px}.settings-toggle{position:absolute;right:-4px;top:-5px;width:16px;height:16px;border:0;border-radius:999px;background:#334155;color:#fff;font-size:10px;line-height:16px;padding:0;cursor:pointer}.popup{position:absolute;bottom:calc(100% + 9px);left:50%;transform:translateX(-50%);min-width:220px;border:1px solid #d8dee8;border-radius:12px;background:#fff;padding:10px;color:#334155;box-shadow:0 18px 40px rgba(15,23,42,.2);z-index:80}.popup.right{left:auto;right:0;transform:none}.popup.hidden{display:none}.popup-row{display:flex;align-items:center;gap:8px;margin-top:7px}.popup-row:first-child{margin-top:0}.popup label{font-size:11px;color:#64748b}.popup input[type=color]{width:34px;height:26px;padding:1px;border:1px solid #d8dee8;border-radius:6px;background:#fff}.popup input[type=range]{width:130px}.mini{font-size:11px;padding:5px 7px}.board-panel{position:absolute;z-index:22;right:2%;top:5%;width:min(42%,620px);height:80%;min-width:360px;min-height:260px;border:1px solid #cbd5e1;border-radius:16px;background:#fff;box-shadow:0 18px 50px rgba(15,23,42,.25);display:flex;flex-direction:column;overflow:hidden;resize:both}.board-panel.board-fullscreen{inset:1%!important;width:auto!important;height:auto!important;min-width:0;min-height:0;resize:none}.board-panel.hidden{display:none}.board-header{display:flex;align-items:center;gap:6px;padding:7px 9px;border-bottom:1px solid #e2e8f0;background:#f8fafc}.board-title{font-size:13px;font-weight:700}.board-tabs{display:flex;gap:4px;min-width:0;overflow:auto;flex:1}.board-tab{border:1px solid #d8dee8;background:#fff;border-radius:7px;padding:4px 7px;font-size:11px;cursor:pointer}.board-tab.active{border-color:#d6aa4b;background:#fff1c9}.board-area{position:relative;flex:1;min-height:0;background:#fffef8}.board-canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:crosshair}.color-grid{display:grid;grid-template-columns:auto auto;gap:8px;align-items:center}.font-control{display:flex;align-items:center;gap:4px;border:1px solid #d8dee8;border-radius:9px;padding:3px 6px;background:#fff;color:#64748b;font-size:11px}.font-control select{border:0;background:transparent;color:#334155;outline:none}.enter-fade{animation:fade .35s ease-out both}.enter-rise{animation:rise .4s cubic-bezier(.16,1,.3,1) both}.enter-zoom{animation:zoom .32s ease-out both}@keyframes fade{from{opacity:0}to{opacity:1}}@keyframes rise{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}@keyframes zoom{from{opacity:0;transform:scale(.92)}to{opacity:1;transform:none}}@media(max-width:1050px){.answer-controls{display:none}.bottombar{justify-content:flex-start;overflow-x:auto}.board-panel{left:4%;right:4%;width:auto;min-width:0}}@media(max-width:800px){.sidebar{position:absolute;z-index:25;left:0;top:0;bottom:0;width:190px}.stage{padding:8px}.topbar{padding:7px 9px}.brand{display:none}.action,.tool{padding:6px 8px}.bottombar{padding:7px;gap:5px}.drawing-tools{gap:4px}}
</style>
</head>
<body>
<div class="app">
  <header class="topbar">
    <div class="brand">研题台</div>
    <div class="offline-badge">脱机课件</div>
    <div id="deckTitle" class="title"></div>
    <div class="spacer"></div>
    <button id="toggleSidebar" class="action" type="button">缩略页</button>
    <button id="fullscreen" class="action" type="button">全屏</button>
  </header>
  <main class="stage-shell">
    <aside id="sidebar" class="sidebar"></aside>
    <section class="stage">
      <div id="slide" class="slide" aria-live="polite"></div>
      <aside id="mathLabDock" class="mathlab-dock" aria-label="数学实验工具栏"></aside>
      <canvas id="annotation" class="annotation" aria-label="课件批注画布"></canvas>
      <section id="boardPanel" class="board-panel hidden" aria-label="板书 1">
        <header class="board-header">
          <span class="board-title">板书 1</span>
          <div id="boardTabs" class="board-tabs"></div>
          <button id="addBoardArea" class="tool mini" type="button">+ 书写区</button>
          <button id="removeBoardArea" class="tool mini" type="button">删除</button>
          <button id="boardFullscreen" class="tool mini" type="button" aria-label="从左侧全屏板书 1">全屏</button>
          <button id="boardScreenshot" class="tool mini" type="button" aria-label="从左侧截图板书 1">截图</button>
          <button id="closeBoard" class="tool mini" type="button">收起</button>
        </header>
        <div id="boardArea" class="board-area">
          <canvas id="boardCanvas" class="board-canvas" aria-label="板书 1书写区 1"></canvas>
        </div>
      </section>
    </section>
  </main>
  <footer class="bottombar">
    <div class="tool-group">
      <button id="prev" class="action" type="button">上一页</button>
      <div id="page" class="page"></div>
      <button id="next" class="action" type="button">下一步</button>
    </div>
    <div class="answer-controls">
      <button id="toggleOptions" class="tool active" type="button">选项</button>
      <button id="toggleAnswer" class="tool" type="button">答案</button>
      <button id="toggleAnalysis" class="tool" type="button">解析</button>
      <button id="toggleSupplementary" class="tool" type="button">补充</button>
    </div>
    <div class="separator"></div>
    <div id="drawingTools" class="drawing-tools" aria-label="书写工具">
      <button id="selectTool" class="tool" type="button" aria-label="选择工具">选择</button>
      <div class="separator"></div>
      <div class="preset-wrap">
        <button id="pen-red" class="tool preset-tool" type="button" aria-label="红色画笔"><span class="swatch"></span>红笔</button>
        <button class="settings-toggle" data-settings-for="pen-red" type="button" aria-label="设置红色画笔">⌃</button>
        <div id="settings-pen-red" class="popup hidden"></div>
      </div>
      <div class="preset-wrap">
        <button id="pen-blue" class="tool preset-tool" type="button" aria-label="蓝色画笔"><span class="swatch"></span>蓝笔</button>
        <button class="settings-toggle" data-settings-for="pen-blue" type="button" aria-label="设置蓝色画笔">⌃</button>
        <div id="settings-pen-blue" class="popup hidden"></div>
      </div>
      <div class="preset-wrap">
        <button id="pen-black" class="tool preset-tool" type="button" aria-label="黑色画笔"><span class="swatch"></span>黑笔</button>
        <button class="settings-toggle" data-settings-for="pen-black" type="button" aria-label="设置黑色画笔">⌃</button>
        <div id="settings-pen-black" class="popup hidden"></div>
      </div>
      <div class="preset-wrap">
        <button id="highlighter-yellow" class="tool preset-tool" type="button" aria-label="黄色荧光笔"><span class="swatch"></span>黄荧光</button>
        <button class="settings-toggle" data-settings-for="highlighter-yellow" type="button" aria-label="设置黄色荧光笔">⌃</button>
        <div id="settings-highlighter-yellow" class="popup hidden"></div>
      </div>
      <div class="preset-wrap">
        <button id="highlighter-green" class="tool preset-tool" type="button" aria-label="绿色荧光笔"><span class="swatch"></span>绿荧光</button>
        <button class="settings-toggle" data-settings-for="highlighter-green" type="button" aria-label="设置绿色荧光笔">⌃</button>
        <div id="settings-highlighter-green" class="popup hidden"></div>
      </div>
      <div class="separator"></div>
      <div class="popup-wrap">
        <button id="eraser" class="tool" type="button" aria-label="橡皮擦">橡皮</button>
        <button id="eraserSettingsToggle" class="settings-toggle" type="button" aria-label="橡皮擦设置与撤销">⌃</button>
        <div id="eraserSettings" class="popup hidden">
          <div class="popup-row"><button id="undoEraser" class="tool mini" type="button">撤销擦除</button></div>
          <div class="popup-row"><label>擦除范围</label><button class="tool mini eraser-size" data-width="12" type="button">12</button><button class="tool mini eraser-size" data-width="24" type="button">24</button><button class="tool mini eraser-size" data-width="48" type="button">48</button></div>
        </div>
      </div>
      <div class="popup-wrap">
        <button id="clearInk" class="tool" type="button">清屏</button>
        <button id="clearSettingsToggle" class="settings-toggle" type="button" aria-label="清屏操作">⌃</button>
        <div id="clearSettings" class="popup hidden"><button id="undoClear" class="tool mini" type="button">撤销清屏</button></div>
      </div>
      <button id="toggleBoard" class="tool" type="button" aria-label="打开板书">板书</button>
      <div class="popup-wrap">
        <button id="colorSettingsToggle" class="tool" type="button" aria-label="页面与板书颜色设置">颜色</button>
        <div id="colorSettings" class="popup right hidden">
          <div class="color-grid">
            <label for="pageColor">页面颜色</label><input id="pageColor" type="color" value="#fffef8" aria-label="页面颜色">
            <label for="textColor">文字颜色</label><input id="textColor" type="color" value="#111827" aria-label="文字颜色">
            <label for="boardColor">板书背景颜色</label><input id="boardColor" type="color" value="#fffef8" aria-label="板书背景颜色">
          </div>
          <div class="popup-row"><button id="resetColors" class="tool mini" type="button">恢复默认颜色</button></div>
        </div>
      </div>
      <label class="font-control">字号
        <select id="fontSize" aria-label="课件字号">
          <option>18</option><option>20</option><option>22</option><option selected>24</option><option>26</option><option>28</option><option>32</option><option>36</option><option>40</option>
        </select>
      </label>
      <button id="shrinkSelectedText" class="tool" type="button" aria-label="缩小所选文本" disabled>字−</button>
      <button id="growSelectedText" class="tool" type="button" aria-label="放大所选文本" disabled>字＋</button>
    </div>
  </footer>
</div>
<script>
(function(){
"use strict";
var deck=${data};
var mathLabSubject=${safeJsonForScript((courseware.subject || "").trim())};
var index=0;
var animationProgress=Object.create(null);
var visibility={options:true,answer:false,analysis:false,supplementary:false};
var drawingPresets={
  "pen-red":{kind:"pen",label:"红色画笔",color:"#dc2626",width:3},
  "pen-blue":{kind:"pen",label:"蓝色画笔",color:"#2563eb",width:3},
  "pen-black":{kind:"pen",label:"黑色画笔",color:"#111827",width:3},
  "highlighter-yellow":{kind:"highlighter",label:"黄色荧光笔",color:"#facc15",width:18},
  "highlighter-green":{kind:"highlighter",label:"绿色荧光笔",color:"#4ade80",width:18}
};
var drawingMode="none";
var eraserWidth=24;
var drawing=false;
var inkBySlide=Object.create(null);
var clearUndoBySurface=Object.create(null);
var boardAreas=[{id:"board-area-1",strokes:[]}];
var activeBoardArea=0;
var activeSurface="slide";
var boardVisible=false;
var positionOverrides=Object.create(null);
var textScaleOverrides=Object.create(null);
var selectedElementId=null;
var selectDrag=null;
var boardFullscreen=false;
var colorPreferences={pageBackgroundColor:"#fffef8",textColor:"#111827",boardBackgroundColor:"#fffef8"};
var presentationFontSize=24;
var $=function(id){return document.getElementById(id);};
var slideEl=$("slide"), sidebar=$("sidebar"), canvas=$("annotation"), ctx=canvas.getContext("2d");
var boardPanel=$("boardPanel"), boardArea=$("boardArea"), boardCanvas=$("boardCanvas"), boardCtx=boardCanvas.getContext("2d");
$("deckTitle").textContent=deck.title || "脱机课件";

function clamp(n,min,max){return Math.max(min,Math.min(max,n));}
function esc(value){return String(value==null?"":value).replace(/[&<>"]/g,function(ch){if(ch==="&")return "&amp;";if(ch==="<")return "&lt;";if(ch===">")return "&gt;";return "&quot;";});}
function isVisibleQuestionElement(element){
  if(!element.questionSection || element.questionSection==="stem") return true;
  return visibility[element.questionSection] !== false;
}
function animationOrder(element){
  var has=(element.enterAnimation&&element.enterAnimation!=="none")||(element.animation&&element.animation!=="none")||(element.actionAnimation&&element.actionAnimation!=="none")||(element.exitAnimation&&element.exitAnimation!=="none");
  var order=Number(element.animationOrder);
  return has && Number.isFinite(order) && order>0 ? order : null;
}
function presentationElements(slide){
  var existing=slide.elements||[];
  if(slide.freeformLayout || slide.type==="courseware") return existing;
  if(slide.type==="section"){
    var items=[{id:"built-title",kind:"text",content:slide.title||"",x:10,y:18,width:80,height:24,fontSize:(slide.textStyles&&slide.textStyles.title&&slide.textStyles.title.fontSize)||38,textAlign:"center"}];
    if(slide.content) items.push({id:"built-content",kind:"text",content:slide.content,x:14,y:48,width:72,height:28,fontSize:(slide.textStyles&&slide.textStyles.content&&slide.textStyles.content.fontSize)||22,textAlign:"center"});
    return items.concat(existing);
  }
  if(slide.type==="question" && slide.questionSnapshot){
    var q=slide.questionSnapshot, items=[];
    items.push({id:"built-stem",kind:"text",content:q.stem||"",x:5,y:5,width:90,height:23,fontSize:(slide.textStyles&&slide.textStyles.stem&&slide.textStyles.stem.fontSize)||26,questionSection:"stem"});
    (q.options||[]).forEach(function(option,i){
      items.push({id:"built-option-"+i,kind:"text",content:"<strong>"+String.fromCharCode(65+i)+".</strong> "+option,x:5+(i%2)*47,y:32+Math.floor(i/2)*15,width:(q.options&&q.options.length>1)?43:90,height:12,fontSize:(slide.textStyles&&slide.textStyles.options&&slide.textStyles.options.fontSize)||20,questionSection:"options"});
    });
    if(q.answer) items.push({id:"built-answer",kind:"text",content:"<strong>参考答案</strong><br>"+q.answer,x:5,y:68,width:42,height:24,fontSize:18,questionSection:"answer"});
    if(q.analysis||q.summary||q.board){
      var body=(q.analysis||"")+(q.summary?"<br><strong>总结</strong><br>"+q.summary:"")+(q.board?"<br><strong>板书</strong><br>"+q.board:"");
      items.push({id:"built-analysis",kind:"text",content:"<strong>解析</strong><br>"+body,x:53,y:68,width:42,height:24,fontSize:18,questionSection:"analysis"});
    }
    return items.concat(existing);
  }
  var result=[];
  if(slide.content) result.push({id:"built-content",kind:"text",content:slide.content,x:5,y:6,width:90,height:88,fontSize:(slide.textStyles&&slide.textStyles.content&&slide.textStyles.content.fontSize)||24});
  return result.concat(existing);
}
function animationSteps(slide){
  var set={};
  presentationElements(slide).forEach(function(element){
    var order=animationOrder(element);if(order!==null)set[order]=true;
    if(element.kind==="text"){
      var pattern=/class="lesson-inline-answer" data-answer-step="(\\d+)"/g, match;
      while((match=pattern.exec(element.content||""))!==null){set[Number(match[1])]=true;}
    }
  });
  return Object.keys(set).map(Number).sort(function(a,b){return a-b;});
}
function shownElements(slide){
  var all=presentationElements(slide).filter(isVisibleQuestionElement);
  var steps=animationSteps(slide), progress=animationProgress[slide.id]||0;
  if(!steps.length) return all;
  var last=progress>0?steps[Math.min(progress,steps.length)-1]:null;
  return all.filter(function(element){var order=animationOrder(element);return order===null||(last!==null&&order<=last);});
}
function styleElement(node,element){
  var slide=deck.slides[index], override=slide&&positionOverrides[slide.id]&&positionOverrides[slide.id][element.id];
  var textScale=slide&&textScaleOverrides[slide.id]&&textScaleOverrides[slide.id][element.id]||1;
  node.style.left=(override?override.x:element.x)+"%"; node.style.top=(override?override.y:element.y)+"%"; node.style.width=element.width+"%"; node.style.height=element.height+"%";
  if(element.fontSize) node.style.fontSize=(element.fontSize*(presentationFontSize/24)*textScale)+"px";
  if(element.fontFamily) node.style.fontFamily=element.fontFamily;
  if(element.fontWeight) node.style.fontWeight=element.fontWeight;
  if(element.fontStyle) node.style.fontStyle=element.fontStyle;
  if(element.textDecoration) node.style.textDecoration=element.textDecoration;
  if(element.color) node.style.color=element.color;
  if(element.kind==="text") node.style.color=colorPreferences.textColor;
  if(element.backgroundColor) node.style.backgroundColor=element.backgroundColor;
  if(element.padding!=null) node.style.padding=element.padding+"px";
  if(element.textAlign) node.style.textAlign=element.textAlign;
  var enter=element.enterAnimation||element.animation;
  if(enter==="fade") node.classList.add("enter-fade");
  if(enter==="rise") node.classList.add("enter-rise");
  if(enter==="zoom") node.classList.add("enter-zoom");
}
function appendRich(node,html){node.classList.add("rich");node.innerHTML=html||"";}
function maskInlineAnswers(node,slide){
  var steps=animationSteps(slide),progress=animationProgress[slide.id]||0;
  var last=progress>0?steps[Math.min(progress,steps.length)-1]:0;
  node.querySelectorAll(".lesson-inline-answer[data-answer-step]").forEach(function(answer){
    if(Number(answer.getAttribute("data-answer-step"))>last)answer.textContent="______";
  });
}
function hexWithAlpha(hex,alpha){
  if(!/^#[0-9a-fA-F]{6}$/.test(String(hex||"")))return hex;
  var r=parseInt(hex.slice(1,3),16),g=parseInt(hex.slice(3,5),16),b=parseInt(hex.slice(5,7),16);
  return "rgba("+r+", "+g+", "+b+", "+alpha+")";
}
function parseMathLabSnapshot(content){
  if(typeof content!=="string"||!content.trim())return null;
  try{
    var parsed=JSON.parse(content);
    if(!parsed||typeof parsed!=="object"||parsed.kind!=="mathLab")return null;
    var version=typeof parsed.version==="number"?parsed.version:0;
    if(version<=0||version>1)return null;
    var objects2d=parsed.geometry2d&&Array.isArray(parsed.geometry2d.objects)?parsed.geometry2d.objects:[];
    var objects3d=parsed.geometry3d&&Array.isArray(parsed.geometry3d.objects)?parsed.geometry3d.objects:[];
    return {
      tab:parsed.tab==="3d"?"3d":"2d",
      objects2d:objects2d.filter(function(item){return item&&typeof item==="object";}),
      objects3d:objects3d.filter(function(item){return item&&typeof item==="object";})
    };
  }catch(error){return null;}
}
function mathLabPoint2D(objects,id){
  for(var i=0;i<objects.length;i++){
    var object=objects[i];
    if(object.id!==id||object.type!=="point")continue;
    if(object.kind==="free")return {x:Number(object.x)||0,y:Number(object.y)||0};
    if(object.kind==="midpoint"){
      var first=mathLabPoint2D(objects,object.parents&&object.parents[0]);
      var second=mathLabPoint2D(objects,object.parents&&object.parents[1]);
      if(first&&second)return {x:(first.x+second.x)/2,y:(first.y+second.y)/2};
    }
    return null;
  }
  return null;
}
function mathLabResolveLinear2D(objects,id,visited){
  var map={};objects.forEach(function(item){if(item&&item.id)map[item.id]=item;});
  var object=map[id];
  if(!object||(object.type!=="segment"&&object.type!=="line"&&object.type!=="ray"))return null;
  if(object.kind==="two-point"){
    var a=mathLabPoint2D(objects,object.parents&&object.parents[0]);
    var b=mathLabPoint2D(objects,object.parents&&object.parents[1]);
    if(!a||!b)return null;
    var dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
    if(len<1e-9)return null;
    return {origin:a,direction:{x:dx/len,y:dy/len},from:a,to:b};
  }
  var through=mathLabPoint2D(objects,object.parents&&object.parents[0]);
  var baseId=object.parents&&object.parents[1];
  if(!through||!baseId||(visited&&visited[baseId]))return null;
  var nextVisited={};if(visited)Object.keys(visited).forEach(function(key){nextVisited[key]=true;});nextVisited[baseId]=true;
  var base=mathLabResolveLinear2D(objects,baseId,nextVisited);
  if(!base)return null;
  var direction=object.kind==="perpendicular"?{x:-base.direction.y,y:base.direction.x}:base.direction;
  return {origin:through,direction:direction,from:through,to:{x:through.x+direction.x,y:through.y+direction.y}};
}
function drawMathLab2D(canvas,snapshot,palette){
  var rect=canvas.getBoundingClientRect();
  var width=Math.max(1,Math.round(rect.width||canvas.clientWidth||320));
  var height=Math.max(1,Math.round(rect.height||canvas.clientHeight||180));
  var dpr=window.devicePixelRatio||1;
  canvas.width=Math.max(1,Math.round(width*dpr));canvas.height=Math.max(1,Math.round(height*dpr));
  var ctx=canvas.getContext("2d");if(!ctx)return;
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.fillStyle=palette.background;ctx.fillRect(0,0,width,height);
  var objects=snapshot.objects2d;
  var view=snapshot.view;
  var transform=view||{scale:Math.max(18,Math.min(width,height)/8),originX:width/2,originY:height/2};
  var toScreen=function(point){return {x:transform.originX+point.x*transform.scale,y:transform.originY-point.y*transform.scale};};
  ctx.lineWidth=1;ctx.strokeStyle=palette.gridMinor;
  if(snapshot.gridVisible!==false){
  for(var gx=-8;gx<=8;gx++){
    var sx=transform.originX+gx*transform.scale;
    ctx.beginPath();ctx.moveTo(sx,0);ctx.lineTo(sx,height);ctx.stroke();
  }
  for(var gy=-8;gy<=8;gy++){
    var sy=transform.originY-gy*transform.scale;
    ctx.beginPath();ctx.moveTo(0,sy);ctx.lineTo(width,sy);ctx.stroke();
  }
  ctx.strokeStyle=palette.axis;ctx.lineWidth=1.2;
  ctx.beginPath();ctx.moveTo(0,transform.originY);ctx.lineTo(width,transform.originY);
  ctx.moveTo(transform.originX,0);ctx.lineTo(transform.originX,height);ctx.stroke();
  }
  objects.forEach(function(object){
    if(!object||object.visible===false)return;
    var style=object.style||{};
    var color=style.color||palette.line;
    var lineWidth=style.lineWidth||2;
    if(object.type==="point"){
      var point=mathLabPoint2D(objects,object.id);if(!point)return;
      var screen=toScreen(point);
      ctx.beginPath();ctx.arc(screen.x,screen.y,style.pointSize||4.5,0,Math.PI*2);
      ctx.fillStyle=color;ctx.fill();
      if(style.showLabel!==false&&object.label){ctx.fillStyle=palette.text;ctx.font="12px ui-monospace,monospace";ctx.fillText(object.label,screen.x+7,screen.y-7);}
      return;
    }
    if(object.type==="polygon"){
      var points=(object.parents||[]).map(function(id){return mathLabPoint2D(objects,id);}).filter(Boolean);
      if(points.length<3)return;
      ctx.beginPath();
      points.forEach(function(point,index){var screen=toScreen(point);if(index===0)ctx.moveTo(screen.x,screen.y);else ctx.lineTo(screen.x,screen.y);});
      ctx.closePath();ctx.fillStyle=hexWithAlpha(color,style.fillOpacity!=null?style.fillOpacity:0.16);ctx.fill();
      ctx.strokeStyle=color;ctx.lineWidth=lineWidth;ctx.stroke();
      return;
    }
    if(object.type==="circle"){
      var center=mathLabPoint2D(objects,object.parents&&object.parents[0]);
      var through=mathLabPoint2D(objects,object.parents&&object.parents[1]);
      if(!center||!through)return;
      var centerScreen=toScreen(center),radius=Math.hypot(through.x-center.x,through.y-center.y)*transform.scale;
      ctx.beginPath();ctx.arc(centerScreen.x,centerScreen.y,radius,0,Math.PI*2);
      ctx.strokeStyle=color;ctx.lineWidth=lineWidth;ctx.stroke();
      return;
    }
    if(object.type==="segment"||object.type==="line"||object.type==="ray"){
      var geometry=mathLabResolveLinear2D(objects,object.id);
      if(!geometry)return;
      var fromScreen=toScreen(geometry.from),toScreenPoint=toScreen(geometry.to);
      if(object.type!=="segment"){
        var span=width+height;
        fromScreen=toScreen({x:geometry.origin.x-geometry.direction.x*span/transform.scale,y:geometry.origin.y-geometry.direction.y*span/transform.scale});
        if(object.type==="ray"){toScreenPoint=toScreen({x:geometry.origin.x+geometry.direction.x*span/transform.scale,y:geometry.origin.y+geometry.direction.y*span/transform.scale});}
        else{toScreenPoint=toScreen({x:geometry.origin.x+geometry.direction.x*span/transform.scale,y:geometry.origin.y+geometry.direction.y*span/transform.scale});}
      }
      ctx.strokeStyle=color;ctx.lineWidth=lineWidth;
      if(object.type==="line")ctx.setLineDash([6,4]);
      ctx.beginPath();ctx.moveTo(fromScreen.x,fromScreen.y);ctx.lineTo(toScreenPoint.x,toScreenPoint.y);ctx.stroke();
      ctx.setLineDash([]);
      return;
    }
    if(object.type==="function"){
      ctx.strokeStyle=color;ctx.lineWidth=lineWidth;
      ctx.beginPath();
      var started=false;
      for(var px=0;px<=width;px+=3){
        var worldX=(px-transform.originX)/transform.scale;
        var worldY=NaN;
        try{worldY=safeEvalMathExpression(object.expression,worldX);}catch(error){worldY=NaN;}
        if(!Number.isFinite(worldY)||Math.abs(worldY)>1e5){started=false;continue;}
        var py=transform.originY-worldY*transform.scale;
        if(!started){ctx.moveTo(px,py);started=true;}else ctx.lineTo(px,py);
      }
      ctx.stroke();
    }
  });
  if(objects.length===0){
    ctx.fillStyle=palette.mutedText;ctx.font="12px system-ui,sans-serif";ctx.textAlign="center";
    ctx.fillText("空白数学实验",width/2,height/2);
  }
}
function safeEvalMathExpression(expression,x){
  var source=String(expression||"").replace(/^y\\s*=\\s*/i,"").replace(/\\bx\\b/g,"("+x+")");
  if(/[^0-9+\\-*/().,^\\s]|Math\\./.test(source.replace(/\\b(sin|cos|tan|sqrt|abs|ln|log|exp|pow|pi|e)\\b/g,"")))return Number.NaN;
  var mapped=source
    .replace(/\\^/g,"**")
    .replace(/\\bsin\\s*\\(/g,"Math.sin(")
    .replace(/\\bcos\\s*\\(/g,"Math.cos(")
    .replace(/\\btan\\s*\\(/g,"Math.tan(")
    .replace(/\\bsqrt\\s*\\(/g,"Math.sqrt(")
    .replace(/\\babs\\s*\\(/g,"Math.abs(")
    .replace(/\\bln\\s*\\(/g,"Math.log(")
    .replace(/\\blog\\s*\\(/g,"Math.log10(")
    .replace(/\\bexp\\s*\\(/g,"Math.exp(")
    .replace(/\\bpi\\b/g,"Math.PI");
  if(/[A-Za-z_]/.test(mapped.replace(/Math\\.[a-zA-Z0-9]+/g,"")))return Number.NaN;
  return Function("return ("+mapped+");")();
}
var mathLabSeed=0;
function mathLabNewId(prefix){mathLabSeed+=1;return prefix+"-"+Date.now().toString(36)+"-"+mathLabSeed.toString(36);}
function mathLabNextLabel(objects,prefix,alphabet){
  var used={};objects.forEach(function(item){if(item&&item.label)used[item.label]=true;});
  if(alphabet){
    var letters="ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    for(var round=0;round<20;round+=1){
      for(var i=0;i<letters.length;i+=1){
        var candidate=round===0?letters[i]:letters[i]+round;
        if(!used[candidate])return candidate;
      }
    }
  }
  for(var index=1;index<500;index+=1){if(!used[prefix+index])return prefix+index;}
  return prefix+(objects.length+1);
}
function mathLabAddPoint2D(objects,world){
  var point={id:mathLabNewId("geo"),type:"point",label:mathLabNextLabel(objects,"P",true),kind:"free",x:world.x,y:world.y,parents:[],visible:true};
  return {objects:objects.concat([point]),id:point.id};
}
function mathLabHitObject2D(objects,object,screen,view){
  var toScreen=function(point){return {x:view.originX+point.x*view.scale,y:view.originY-point.y*view.scale};};
  if(object.type==="segment"||object.type==="line"||object.type==="ray"){
    var geometry=mathLabResolveLinear2D(objects,object.id);
    if(!geometry)return false;
    var a=toScreen(geometry.from),b=toScreen(geometry.to);
    var dx=b.x-a.x,dy=b.y-a.y,len2=dx*dx+dy*dy;
    if(len2<1e-9)return Math.hypot(screen.x-a.x,screen.y-a.y)<=9;
    var t=Math.max(0,Math.min(1,((screen.x-a.x)*dx+(screen.y-a.y)*dy)/len2));
    return Math.hypot(screen.x-(a.x+dx*t),screen.y-(a.y+dy*t))<=9;
  }
  if(object.type==="circle"){
    var center=mathLabPoint2D(objects,object.parents&&object.parents[0]);
    var through=mathLabPoint2D(objects,object.parents&&object.parents[1]);
    if(!center||!through)return false;
    var radius=Math.hypot(through.x-center.x,through.y-center.y)*view.scale;
    var centerScreen=toScreen(center);
    return Math.abs(Math.hypot(screen.x-centerScreen.x,screen.y-centerScreen.y)-radius)<=9;
  }
  if(object.type==="polygon"){
    var points=(object.parents||[]).map(function(id){return mathLabPoint2D(objects,id);}).filter(Boolean);
    if(points.length<3)return false;
    var inside=false;
    for(var i=0,j=points.length-1;i<points.length;j=i,i+=1){
      var pi=toScreen(points[i]),pj=toScreen(points[j]);
      if((pi.y>screen.y)!==(pj.y>screen.y)&&screen.x<((pj.x-pi.x)*(screen.y-pi.y))/(pj.y-pi.y||1e-9)+pi.x)inside=!inside;
    }
    return inside;
  }
  return false;
}
function mathLabObjectById(objects,id){
  for(var i=0;i<objects.length;i+=1){if(objects[i]&&objects[i].id===id)return objects[i];}
  return null;
}
/** 脱机课件中的简易作图工具；3D 支持建系、模型与虚线展示。 */
function applyMathLabToolClick(snapshot,input){
  var objects=input.tab==="3d"?snapshot.objects3d:snapshot.objects2d;
  var tool=input.tool,pending=input.pendingIds.slice(),world=input.world,selectedId=input.selectedId||null;
  var next=objects.slice(),changed=false,message="",newSelected=selectedId;
  if(input.tab==="3d"){
    return {objects:objects,pendingIds:[],selectedId:selectedId,changed:false,message:"可使用建系工具或插入立体模型；复杂空间作图请在在线课堂操作"};
  }
  if(tool==="move"){return {objects:objects,pendingIds:[],selectedId:input.pointId||input.objectId||null,changed:false,message:""};}
  if(tool==="point"){
    var addedPoint=mathLabAddPoint2D(next,world);next=addedPoint.objects;newSelected=addedPoint.id;changed=true;
    return {objects:next,pendingIds:[],selectedId:newSelected,changed:changed,message:"已添加点"};
  }
  if(tool==="segment"||tool==="line"||tool==="ray"||tool==="circle"){
    var pickedId=input.pointId;
    if(!pickedId){var created=mathLabAddPoint2D(next,world);next=created.objects;pickedId=created.id;changed=true;}
    if(pending.length===0)return {objects:next,pendingIds:[pickedId],selectedId:pickedId,changed:changed,message:"请再点击一个点"};
    if(pending[0]===pickedId)return {objects:next,pendingIds:[],selectedId:pickedId,changed:changed,message:"请选择另一个点"};
    var linear={id:mathLabNewId("geo"),type:tool==="circle"?"circle":tool,label:mathLabNextLabel(next,tool==="circle"?"c":"l"),kind:tool==="circle"?undefined:"two-point",parents:[pending[0],pickedId],visible:true};
    if(tool==="circle")delete linear.kind;
    next=next.concat([linear]);
    return {objects:next,pendingIds:[],selectedId:linear.id,changed:true,message:"已创建对象"};
  }
  if(tool==="polygon"){
    var vertexId=input.pointId;
    if(vertexId&&pending.length>=3&&vertexId===pending[0]){
      var closed={id:mathLabNewId("geo"),type:"polygon",label:mathLabNextLabel(next,"poly"),parents:pending.slice(),visible:true};
      return {objects:next.concat([closed]),pendingIds:[],selectedId:closed.id,changed:true,message:"已创建多边形"};
    }
    if(!vertexId){var newVertex=mathLabAddPoint2D(next,world);next=newVertex.objects;vertexId=newVertex.id;changed=true;}
    if(pending.indexOf(vertexId)>=0){
      return {objects:next,pendingIds:pending,selectedId:vertexId,changed:changed,message:"该点已加入多边形，点击第一个点或“完成多边形”闭合"};
    }
    var nextPending=pending.concat([vertexId]);
    return {objects:next,pendingIds:nextPending,selectedId:vertexId,changed:changed,message:nextPending.length>=3?"点击第一个点或“完成多边形”闭合":"继续点击添加顶点"};
  }
  if(tool==="midpoint"){
    if(!input.pointId)return {objects:objects,pendingIds:[],selectedId:selectedId,changed:false,message:"请依次点击两个已有点"};
    if(pending.length===0)return {objects:objects,pendingIds:[input.pointId],selectedId:input.pointId,changed:false,message:""};
    if(pending[0]===input.pointId)return {objects:objects,pendingIds:[],selectedId:selectedId,changed:false,message:"请选择两个不同的点"};
    var midpoint={id:mathLabNewId("geo"),type:"point",label:mathLabNextLabel(next,"M",true),kind:"midpoint",x:0,y:0,parents:[pending[0],input.pointId],visible:true};
    return {objects:next.concat([midpoint]),pendingIds:[],selectedId:midpoint.id,changed:true,message:"已创建中点"};
  }
  if(tool==="intersection"){
    if(!input.objectId)return {objects:objects,pendingIds:[],selectedId:selectedId,changed:false,message:"请依次点击两条线或圆"};
    if(pending.length===0)return {objects:objects,pendingIds:[input.objectId],selectedId:input.objectId,changed:false,message:"再点击一条线或圆"};
    var intersection={id:mathLabNewId("geo"),type:"point",label:mathLabNextLabel(next,"I",true),kind:"intersection",x:0,y:0,parents:[pending[0],input.objectId],visible:true};
    return {objects:next.concat([intersection]),pendingIds:[],selectedId:intersection.id,changed:true,message:"已创建交点"};
  }
  if(tool==="perpendicular"||tool==="parallel"){
    if(pending.length===0){if(input.pointId)return {objects:objects,pendingIds:[input.pointId],selectedId:input.pointId,changed:false,message:"再点击一条线"};if(input.objectId)return {objects:objects,pendingIds:[input.objectId],selectedId:input.objectId,changed:false,message:"再点击一个点"};}
    if(pending.length===1&&((input.pointId&&pending[0]!==input.pointId)||(input.objectId&&pending[0]!==input.objectId))){
      var derived={id:mathLabNewId("geo"),type:"line",label:mathLabNextLabel(next,"l"),kind:tool==="parallel"?"parallel":"perpendicular",parents:[input.pointId||pending[0],input.objectId||pending[0]],visible:true};
      return {objects:next.concat([derived]),pendingIds:[],selectedId:derived.id,changed:true,message:"已创建派生直线"};
    }
    return {objects:objects,pendingIds:[],selectedId:selectedId,changed:false,message:"请依次点击一个点和一条线"};
  }
  if(tool==="length"||tool==="angle"){
    if(!input.pointId)return {objects:objects,pendingIds:[],selectedId:selectedId,changed:false,message:tool==="length"?"请点击两个已有点":"请依次点击三个已有点"};
    var measurePending=pending.concat([input.pointId]);
    var required=tool==="length"?2:3;
    if(measurePending.length<required)return {objects:objects,pendingIds:measurePending,selectedId:input.pointId,changed:false,message:""};
    if(Object.keys(measurePending.reduce(function(acc,id){acc[id]=true;return acc;},{})).length<required){
      return {objects:objects,pendingIds:[],selectedId:selectedId,changed:false,message:"请选择不同的点"};
    }
    var measure={id:mathLabNewId("geo"),type:tool,label:mathLabNextLabel(next,tool==="length"?"d":"α"),parents:measurePending,visible:true};
    return {objects:next.concat([measure]),pendingIds:[],selectedId:measure.id,changed:true,message:tool==="length"?"已度量长度":"已度量角度"};
  }
  if(tool==="area"){
    var target=input.objectId?mathLabObjectById(objects,input.objectId):null;
    if(!target||target.type!=="polygon")return {objects:objects,pendingIds:[],selectedId:selectedId,changed:false,message:"请点击一个多边形"};
    var area={id:mathLabNewId("geo"),type:"area",label:mathLabNextLabel(next,"S"),parents:[target.id],visible:true};
    return {objects:next.concat([area]),pendingIds:[],selectedId:area.id,changed:true,message:"已度量面积"};
  }
  return {objects:objects,pendingIds:[],selectedId:selectedId,changed:false,message:"脱机课件暂不支持该工具"};
}
function finishMathLabPending(snapshot,input){
  var objects=input.tab==="3d"?snapshot.objects3d:snapshot.objects2d;
  if(input.tab==="3d"||input.tool!=="polygon"){
    return {objects:objects,pendingIds:input.pendingIds,selectedId:input.selectedId||null,changed:false,message:"脱机课件暂不支持该操作"};
  }
  if(input.pendingIds.length<3){
    return {objects:objects,pendingIds:input.pendingIds,selectedId:input.selectedId||null,changed:false,message:"至少需要 3 个顶点"};
  }
  var polygon={id:mathLabNewId("geo"),type:"polygon",label:mathLabNextLabel(objects,"poly"),parents:input.pendingIds.slice(),visible:true};
  return {objects:objects.concat([polygon]),pendingIds:[],selectedId:polygon.id,changed:true,message:"已创建多边形"};
}
function mathLabRing3D(radius,sides,z){
  var ring=[];
  for(var index=0;index<sides;index+=1){
    var angle=Math.PI/2+(index/sides)*Math.PI*2;
    ring.push({x:Math.cos(angle)*radius,y:Math.sin(angle)*radius,z:z});
  }
  return ring;
}
function mathLabAddPoint3D(objects,coordinate){
  var point={id:mathLabNewId("solid"),type:"point3d",label:mathLabNextLabel(objects,"P",true),kind:"free",x:coordinate.x,y:coordinate.y,z:coordinate.z,parents:[],visible:true};
  return {objects:objects.concat([point]),id:point.id};
}
function mathLabAppendPrism(objects,base,offset){
  var next=objects.slice(),pointIds=[],count=base.length;
  var coordinates=base.concat(base.map(function(point){return {x:point.x+offset.x,y:point.y+offset.y,z:point.z+offset.z};}));
  coordinates.forEach(function(coordinate){var added=mathLabAddPoint3D(next,coordinate);next=added.objects;pointIds.push(added.id);});
  function addEdge(a,b){next=next.concat([{id:mathLabNewId("solid"),type:"edge3d",label:mathLabNextLabel(next,"e"),parents:[a,b],visible:true}]);}
  function addFace(ids){next=next.concat([{id:mathLabNewId("solid"),type:"face3d",label:mathLabNextLabel(next,"f"),parents:ids,color:"#5A95BF",visible:true}]);}
  for(var index=0;index<count;index+=1){
    var nextIndex=(index+1)%count;
    addEdge(pointIds[index],pointIds[nextIndex]);
    addEdge(pointIds[count+index],pointIds[count+nextIndex]);
    addEdge(pointIds[index],pointIds[count+index]);
  }
  var bottom=[],top=[];
  for(var i=0;i<count;i+=1){bottom.unshift(pointIds[count-1-i]);top.push(pointIds[count+i]);}
  addFace(bottom);addFace(top);
  for(var side=0;side<count;side+=1){
    var sideNext=(side+1)%count;
    addFace([pointIds[side],pointIds[sideNext],pointIds[count+sideNext],pointIds[count+side]]);
  }
  return {objects:next,pointIds:pointIds};
}
function mathLabAppendPyramid(objects,base,apex){
  var next=objects.slice(),pointIds=[],count=base.length;
  base.concat([apex]).forEach(function(coordinate){var added=mathLabAddPoint3D(next,coordinate);next=added.objects;pointIds.push(added.id);});
  function addEdge(a,b){next=next.concat([{id:mathLabNewId("solid"),type:"edge3d",label:mathLabNextLabel(next,"e"),parents:[a,b],visible:true}]);}
  function addFace(ids){next=next.concat([{id:mathLabNewId("solid"),type:"face3d",label:mathLabNextLabel(next,"f"),parents:ids,color:"#D4A24C",visible:true}]);}
  var apexIndex=count;
  for(var index=0;index<count;index+=1){
    var nextIndex=(index+1)%count;
    addEdge(pointIds[index],pointIds[nextIndex]);
    addEdge(pointIds[index],pointIds[apexIndex]);
  }
  var bottom=[];
  for(var i=0;i<count;i+=1)bottom.unshift(pointIds[count-1-i]);
  addFace(bottom);
  for(var side=0;side<count;side+=1)addFace([pointIds[side],pointIds[(side+1)%count],pointIds[apexIndex]]);
  return {objects:next,pointIds:pointIds};
}
function mathLabAppendBox(objects,size){
  var hx=size.x/2,hy=size.y/2,hz=size.z/2;
  var base=[
    {x:-hx,y:-hy,z:-hz},{x:hx,y:-hy,z:-hz},{x:hx,y:hy,z:-hz},{x:-hx,y:hy,z:-hz}
  ];
  return mathLabAppendPrism(objects,base,{x:0,y:0,z:size.z});
}
function buildMathLabModel(id,objects){
  var result=null;
  if(id==="cube")result=mathLabAppendBox(objects,{x:3,y:3,z:3});
  else if(id==="cuboid")result=mathLabAppendBox(objects,{x:4,y:3,z:3});
  else if(id==="parallelepiped")result=mathLabAppendPrism(objects,[
    {x:-2,y:-1.2,z:-1.5},{x:2,y:-1.2,z:-1.5},{x:2,y:1.2,z:-1.5},{x:-2,y:1.2,z:-1.5}
  ],{x:0.9,y:0.6,z:3});
  else if(id==="prism")result=mathLabAppendPrism(objects,[
    {x:-2,y:-1.5,z:-1.5},{x:2,y:-1.5,z:-1.5},{x:0,y:2,z:-1.5}
  ],{x:0,y:0,z:3});
  else if(id==="regularPrism")result=mathLabAppendPrism(objects,mathLabRing3D(1.8,6,-1.5),{x:0,y:0,z:3});
  else if(id==="pyramid")result=mathLabAppendPyramid(objects,[
    {x:-2,y:-1.5,z:-1.5},{x:2,y:-1.5,z:-1.5},{x:2,y:-1.5,z:1.5},{x:-2,y:-1.5,z:1.5}
  ],{x:0,y:0,z:2.4});
  else if(id==="tetrahedron")result=mathLabAppendPyramid(objects,mathLabRing3D(2,3,-1.4),{x:0,y:0,z:2});
  else if(id==="cylinder")result=mathLabAppendPrism(objects,mathLabRing3D(1.6,20,-1.6),{x:0,y:0,z:3.2});
  else if(id==="cone")result=mathLabAppendPyramid(objects,mathLabRing3D(1.8,20,-1.6),{x:0,y:0,z:1.6});
  if(!result)return {objects:objects,pointIds:[]};
  return {objects:result.objects,pointIds:result.pointIds};
}
var MATH_LAB_TOOL2D=[
  {id:"move",label:"移动/选择"},{id:"point",label:"点"},{id:"segment",label:"线段"},{id:"line",label:"直线"},
  {id:"ray",label:"射线"},{id:"polygon",label:"多边形"},{id:"circle",label:"圆"},{id:"midpoint",label:"中点"},
  {id:"intersection",label:"交点"},{id:"perpendicular",label:"垂线"},{id:"parallel",label:"平行线"},{id:"length",label:"度量长度"},{id:"angle",label:"度量角度"},{id:"area",label:"度量面积"}
];
var MATH_LAB_TOOL3D=[
  {id:"move",label:"移动/旋转"},{id:"point",label:"顶点"},{id:"edge",label:"棱"},{id:"face",label:"面"},
  {id:"midpoint",label:"中点"},{id:"distance",label:"度量距离"},{id:"angle",label:"度量角度"},
  {id:"area",label:"度量面积"},{id:"volume",label:"度量体积"}
];
var MATH_LAB_MODELS=[
  {id:"cube",label:"正方体"},{id:"cuboid",label:"长方体"},{id:"parallelepiped",label:"平行六面体"},
  {id:"prism",label:"三棱柱"},{id:"regularPrism",label:"棱柱"},{id:"pyramid",label:"四棱锥"},
  {id:"tetrahedron",label:"三棱锥"},{id:"cylinder",label:"圆柱"},{id:"cone",label:"圆锥"}
];
/** 上课页左侧圆锥小组件与线段简易编辑，脱机版与在线版共用交互术语。 */
var MathLabDock=(function(){
  var host=null,sessions=[],activeId=null,popup=null,showModels=false;
  var quick={"2d":["move","point","segment","circle"],"3d":["move","point","edge","axis:x","axis:y","axis:z"]};
  try{var saved=JSON.parse(localStorage.getItem("inteschool:classroom-math-lab-quick-actions:v1")||"null");if(saved&&Array.isArray(saved["2d"]))quick["2d"]=saved["2d"].map(function(id){return id.replace("2d:","");});if(saved&&Array.isArray(saved["3d"]))quick["3d"]=saved["3d"].map(function(id){return id.replace("3d:","");});}catch(error){}
  function active(){for(var i=0;i<sessions.length;i+=1)if(sessions[i].id===activeId)return sessions[i];return sessions.length?sessions[sessions.length-1]:null;}
  function close(){if(popup){popup.remove();popup=null;}render();}
  function button(text,label,fn,activeState){var b=document.createElement("button");b.type="button";b.textContent=text;b.setAttribute("aria-label",label);b.title=label;b.style.cssText="min-height:36px;padding:7px 10px;border:1px solid #d8dee8;border-radius:8px;background:"+(activeState?"#172554":"#fff")+";color:"+(activeState?"#fde68a":"#334155")+";cursor:pointer";b.addEventListener("click",function(e){e.stopPropagation();fn();});return b;}
  function dialog(title,description){close();popup=document.createElement("section");popup.setAttribute("role","dialog");popup.setAttribute("aria-label",title);popup.style.cssText="position:fixed;z-index:120;right:3%;top:6%;width:min(720px,90vw);max-height:84vh;overflow:auto;background:#fff;border:1px solid #d8dee8;border-radius:14px;padding:20px;box-shadow:0 24px 70px rgba(15,23,42,.3)";var h=document.createElement("h3");h.textContent=title;h.style.cssText="margin:0 0 5px;font-size:18px";popup.appendChild(h);var p=document.createElement("p");p.textContent=description;p.style.cssText="margin:0 0 14px;color:#64748b;font-size:13px";popup.appendChild(p);popup.appendChild(button("×","关闭弹窗",close));document.body.appendChild(popup);return popup;}
  function saveQuick(){try{var out={"2d":quick["2d"].map(function(id){return "2d:"+id;}),"3d":quick["3d"].map(function(id){return id.indexOf("axis:")===0?id:"3d:"+id;})};localStorage.setItem("inteschool:classroom-math-lab-quick-actions:v1",JSON.stringify(out));}catch(error){}}
  function openTools(){
    var s=active(),d=dialog("数学实验简易编辑",s?"正在编辑："+(s.title||"数学实验")+" · "+(s.getTab()==="3d"?"立体几何":"平面几何")+"；快捷工具独立保存。":"请先点击一个数学实验素材区。");if(!s)return;
    var tab=s.getTab(),tools=tab==="3d"?MATH_LAB_TOOL3D:MATH_LAB_TOOL2D;
    var quickTitle=document.createElement("h4");quickTitle.textContent="课堂快捷工具";d.appendChild(quickTitle);var quickRow=document.createElement("div");quickRow.style.cssText="display:flex;flex-wrap:wrap;gap:6px";d.appendChild(quickRow);
    quick[tab].forEach(function(id){var isAxis=id.indexOf("axis:")===0,item=tools.filter(function(t){return t.id===id;})[0];quickRow.appendChild(button(isAxis?"↗ "+id.slice(5):item?item.label:id,isAxis?id.slice(5)+" 轴":(tab==="3d"?"立体几何":"平面几何")+(item?item.label:id),function(){if(isAxis)s.addAxis(id.slice(5));else s.setTool(id);openTools();}));});
    d.appendChild(button("设置","设置快捷工具",function(){var settings=document.createElement("div");settings.setAttribute("data-testid","math-lab-quick-settings");(tab==="3d"?tools.map(function(t){return t.id;}).concat(["axis:x","axis:y","axis:z"]):tools.map(function(t){return t.id;})).forEach(function(id){var label=document.createElement("label");label.style.cssText="display:inline-flex;gap:4px;margin:5px";var input=document.createElement("input");input.type="checkbox";input.checked=quick[tab].indexOf(id)>=0;input.setAttribute("aria-label","快捷工具"+id);input.addEventListener("change",function(){if(input.checked)quick[tab].push(id);else quick[tab]=quick[tab].filter(function(value){return value!==id;});saveQuick();});label.appendChild(input);label.appendChild(document.createTextNode(id));settings.appendChild(label);});d.appendChild(settings);}));
    var heading=document.createElement("h4");heading.textContent="全部"+(tab==="3d"?"立体":"平面")+"几何工具";d.appendChild(heading);var row=document.createElement("div");row.style.cssText="display:flex;flex-wrap:wrap;gap:6px";d.appendChild(row);
    tools.forEach(function(item){var b=button(item.label,(tab==="3d"?"立体几何":"平面几何")+item.label,function(){s.setTool(item.id);openTools();},s.getTool()===item.id);b.setAttribute("data-tool-dimension",tab);b.setAttribute("data-tool",item.id);row.appendChild(b);});
    if(tab==="3d"){var axes=document.createElement("div");["x","y","z"].forEach(function(axis){axes.appendChild(button("↗ "+axis,"建立 "+axis+" 轴",function(){s.addAxis(axis);openTools();}));});d.appendChild(axes);if(showModels){MATH_LAB_MODELS.forEach(function(model){d.appendChild(button(model.label,"插入"+model.label,function(){s.insertModel(model.id);openTools();}));});}}
    d.appendChild(button("＋","放大画布",s.zoomIn));d.appendChild(button("－","缩小画布",s.zoomOut));d.appendChild(button("⌖","重置视图",s.resetView));d.appendChild(button("▦",s.getShowGrid()?"隐藏网格":"显示网格",s.toggleGrid));d.appendChild(button("↺","重置实验",function(){s.resetExperiment();openTools();}));
    var status=document.createElement("p");status.setAttribute("role","status");status.textContent=s.getHint()||"修改仅保留在本次脱机课堂。";d.appendChild(status);
  }
  function openWidgets(){
    var d=dialog("数学实验立体几何小组件","每添加一个模型都会新开独立展示区；顶点按 A₁、A₂……编号，遮挡棱为虚线。"),slide=deck.slides[index],items=slide?presentationElements(slide).filter(function(e){return e.kind==="mathLab"&&String(e.title||"").indexOf("立体展示区 ")===0;}):[];
    d.appendChild(button("＋ 添加立体几何展示区","添加立体几何展示区",function(){if(!slide)return;var n=items.length,label=mathLabGroupLabel(n),id=mathLabNewId("display");var snapshot=parseMathLabSnapshot(JSON.stringify({version:1,kind:"mathLab",tab:"3d",geometry3d:{objects:buildMathLabModel("cone",[]).objects}}));snapshot.objects3d=mathLabLabelGroup(snapshot.objects3d,n);slide.elements=slide.elements||[];slide.elements.push({id:id,kind:"mathLab",title:"立体展示区 "+label,content:JSON.stringify({version:1,kind:"mathLab",tab:"3d",geometry2d:{objects:[]},geometry3d:{objects:snapshot.objects3d}}),x:8+(n%2)*46,y:8+(Math.floor(n/2)%2)*46,width:44,height:44});selectedElementId=id;close();renderSlide();}));
    items.forEach(function(item){d.appendChild(button("立体展示区 "+item.title.slice(6),"选择"+item.title,function(){selectedElementId=item.id;activeId=item.id;close();renderSlide();}));});
  }
  function render(){if(!host)return;host.innerHTML="";if(!sessions.length){host.style.display="none";return;}host.style.display="flex";host.setAttribute("data-dock-state",popup?"expanded":"collapsed");host.setAttribute("data-models-state",showModels?"collapsed":"hidden");host.appendChild(button("△","数学实验立体几何小组件",openWidgets));host.appendChild(button("╱","数学实验编辑工具",openTools));}
  return {mount:function(node){host=node;render();},isAvailable:function(){return Boolean(host);},attach:function(c){sessions=sessions.filter(function(x){return x.id!==c.id;});sessions.push(c);if(!activeId)activeId=c.id;render();},select:function(id){activeId=id;render();},reset:function(){sessions=[];activeId=null;close();},setShowModels:function(v){showModels=Boolean(v);render();},render:render,initial:function(content){return parseMathLabSnapshot(content);}};
})();
function mathLabGroupLabel(index){var value=Math.max(0,index),label="";do{label=String.fromCharCode(65+value%26)+label;value=Math.floor(value/26)-1;}while(value>=0);return label;}
function mathLabLabelGroup(objects,group){var n=0,letters="₀₁₂₃₄₅₆₇₈₉";return objects.map(function(o){if(o.type!=="point3d")return o;n+=1;var suffix=String(n).split("").map(function(d){return letters[Number(d)];}).join("");return Object.assign({},o,{label:mathLabGroupLabel(group)+suffix});});}
function mathLabProject(point,center){var yaw=-0.62,pitch=0.48,cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch),x=point.x*cy-point.y*sy,y1=point.x*sy+point.y*cy,y=point.z*cp+y1*sp,z=y1*cp-point.z*sp,scale=44*22/Math.max(7.7,22+z);return {x:center.x+x*scale,y:center.y-y*scale,z:z};}
function drawMathLab3D(canvas,objects){var ctx=canvas.getContext("2d");if(!ctx)return;var rect=canvas.getBoundingClientRect(),w=Math.max(1,Math.round(rect.width||640)),h=Math.max(1,Math.round(rect.height||360)),dpr=window.devicePixelRatio||1,center={x:w/2,y:h/2};canvas.width=w*dpr;canvas.height=h*dpr;ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle="#fff";ctx.fillRect(0,0,w,h);var map={};objects.forEach(function(o){if(o.type==="point3d")map[o.id]=o;});
  objects.filter(function(o){return o.type==="face3d"&&o.visible!==false;}).forEach(function(o){var points=o.parents.map(function(id){return map[id];}).filter(Boolean).map(function(p){return mathLabProject(p,center);});if(points.length<3)return;ctx.beginPath();points.forEach(function(p,i){if(i===0)ctx.moveTo(p.x,p.y);else ctx.lineTo(p.x,p.y);});ctx.closePath();ctx.fillStyle="rgba(90,149,191,.25)";ctx.fill();ctx.strokeStyle="#5a95bf";ctx.stroke();});
  objects.filter(function(o){return o.type==="edge3d"&&o.visible!==false;}).forEach(function(o){var a=map[o.parents[0]],b=map[o.parents[1]];if(!a||!b)return;var pa=mathLabProject(a,center),pb=mathLabProject(b,center),hidden=(pa.z+pb.z)/2>1.1&&!(o.style&&o.style.axis);ctx.setLineDash(hidden?[6,4]:[]);ctx.strokeStyle="#243b53";ctx.lineWidth=1.8;ctx.beginPath();ctx.moveTo(pa.x,pa.y);ctx.lineTo(pb.x,pb.y);ctx.stroke();ctx.setLineDash([]);if(o.style&&o.style.arrow){var angle=Math.atan2(pb.y-pa.y,pb.x-pa.x);ctx.beginPath();ctx.moveTo(pb.x,pb.y);ctx.lineTo(pb.x-Math.cos(angle-.5)*10,pb.y-Math.sin(angle-.5)*10);ctx.lineTo(pb.x-Math.cos(angle+.5)*10,pb.y-Math.sin(angle+.5)*10);ctx.closePath();ctx.fillStyle="#243b53";ctx.fill();}});
  objects.filter(function(o){return o.type==="point3d"&&o.visible!==false&&!(o.style&&o.style.axisOrigin);}).forEach(function(o){var p=mathLabProject(o,center);ctx.beginPath();ctx.arc(p.x,p.y,4,0,Math.PI*2);ctx.fillStyle="#fff";ctx.fill();ctx.strokeStyle="#b8842f";ctx.stroke();ctx.fillStyle="#102a43";ctx.font="12px system-ui";ctx.fillText(o.label,p.x+7,p.y-7);});canvas.setAttribute("data-hidden-edges","true");}
function mathLabAddAxis(objects,axis){var origin=null;objects.forEach(function(o){if(o.style&&o.style.axisOrigin)origin=o;});var next=objects.slice();if(!origin){origin={id:mathLabNewId("solid"),type:"point3d",label:"O",kind:"free",x:0,y:0,z:0,parents:[],visible:true,style:{axisOrigin:true}};next.push(origin);}var end=mathLabAddPoint3D(next,{x:axis==="x"?5:0,y:axis==="y"?5:0,z:axis==="z"?5:0});next=end.objects.map(function(o){return o.id===end.id?Object.assign({},o,{label:axis,style:{axisLabel:true}}):o;});next.push({id:mathLabNewId("solid"),type:"edge3d",label:axis+" 轴",parents:[origin.id,end.id],visible:true,style:{arrow:true,axis:true}});return next;}
function renderMathLabEmbed(element){
  var snapshot=parseMathLabSnapshot(element.content);
  var wrap=document.createElement("div");
  wrap.className="mathlab-embed";
  wrap.style.cssText="position:relative;width:100%;height:100%;overflow:hidden;border-radius:8px;background:#fff;border:1px solid #d8dee8";
  if(!snapshot){
    wrap.innerHTML='<div style="height:100%;display:flex;align-items:center;justify-content:center;font-size:12px;color:#64748b">数学实验内容无效或已损坏</div>';
    return wrap;
  }
  var activeTab=snapshot.tab;
  if(activeTab==="2d"&&snapshot.objects2d.length===0&&snapshot.objects3d.length>0)activeTab="3d";
  if(activeTab==="3d"&&snapshot.objects3d.length===0&&snapshot.objects2d.length>0)activeTab="2d";
  var canvas=document.createElement("canvas");
  canvas.style.cssText="position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;cursor:grab";
  wrap.appendChild(canvas);
  var palette={background:"#ffffff",gridMinor:"#eef2f7",axis:"#94a3b8",text:"#102a43",mutedText:"#64748b",line:"#243b53",point:"#b8842f",selection:"#b8842f",pointFill:"#ffffff",dependentPoint:"#94a3b8",polygonStroke:"#243b53",circle:"#243b53",measurement:"#475569",draft:"#b8842f"};
  canvas.setAttribute("data-math-lab-tab",activeTab);
  var selectedId=null;
  var drag=null;
  var pendingIds=[];
  var tool="move";
  var hint="";
  // 画图工具由页面左侧的折叠工具栏统一提供，离线版与在线版保持一致。
  var applyToolClick=function(payload){
    var result=applyMathLabToolClick(snapshot,{
      tab:activeTab,tool:tool,pendingIds:pendingIds,world:payload.world,pointId:payload.pointId,
      objectId:payload.objectId,selectedId:selectedId
    });
    pendingIds=result.pendingIds;
    selectedId=result.selectedId;
    hint=result.message||"";
    if(result.changed){
      if(activeTab==="3d")snapshot.objects3d=result.objects;else snapshot.objects2d=result.objects;
    }
    wrap.setAttribute("data-selected-id",selectedId||"");
    wrap.setAttribute("data-active-tool",tool);
    draw();
    renderDock();
  };
  var finishPending=function(){
    var result=finishMathLabPending(snapshot,{tab:activeTab,tool:tool,pendingIds:pendingIds,selectedId:selectedId});
    pendingIds=result.pendingIds;
    selectedId=result.selectedId;
    hint=result.message||"";
    if(result.changed){
      if(activeTab==="3d")snapshot.objects3d=result.objects;else snapshot.objects2d=result.objects;
    }
    wrap.setAttribute("data-selected-id",selectedId||"");
    draw();
    renderDock();
  };
  var draw=function(){
    if(activeTab==="3d"){drawMathLab3D(canvas,snapshot.objects3d);return;}
    drawMathLab2D(canvas,snapshot,palette);
    if(selectedId){
      var ctx2=canvas.getContext("2d");
      var rect2=canvas.getBoundingClientRect();
      var width2=Math.max(1,Math.round(rect2.width||320)),height2=Math.max(1,Math.round(rect2.height||180)),dpr2=window.devicePixelRatio||1;
      if(!ctx2)return;
      ctx2.setTransform(dpr2,0,0,dpr2,0,0);
      var view2=snapshot.view||{scale:Math.max(18,Math.min(width2,height2)/8),originX:width2/2,originY:height2/2};
      for(var i=0;i<snapshot.objects2d.length;i++){
        var object=snapshot.objects2d[i];
        if(!object||object.id!==selectedId||object.type!=="point")continue;
        var point=mathLabPoint2D(snapshot.objects2d,object.id);
        if(!point)continue;
        var sx=view2.originX+point.x*view2.scale,sy=view2.originY-point.y*view2.scale;
        ctx2.beginPath();ctx2.arc(sx,sy,10,0,Math.PI*2);
        ctx2.strokeStyle=palette.selection;ctx2.lineWidth=2;ctx2.stroke();
      }
    }
  };
  snapshot.view=null;
  var viewFor=function(width,height){
    if(!snapshot.view)snapshot.view={scale:Math.max(18,Math.min(width,height)/8),originX:width/2,originY:height/2};
    return snapshot.view;
  };
  var canvasSize=function(){
    var rect=canvas.getBoundingClientRect();
    return {width:Math.max(1,Math.round(rect.width||canvas.clientWidth||320)),height:Math.max(1,Math.round(rect.height||canvas.clientHeight||180))};
  };
  var localPoint=function(event){
    var rect=canvas.getBoundingClientRect(),size=canvasSize();
    return {x:(event.clientX-rect.left)*(size.width/(rect.width||size.width)),y:(event.clientY-rect.top)*(size.height/(rect.height||size.height))};
  };
  var updateView=function(transform){snapshot.view=transform;};
  var zoomBy=function(factor){
    if(activeTab!=="2d")return;
    var size=canvasSize(),view=viewFor(size.width,size.height);
    var nextScale=Math.min(240,Math.max(10,view.scale*factor));
    var center={x:size.width/2,y:size.height/2};
    var world={x:(center.x-view.originX)/view.scale,y:(view.originY-center.y)/view.scale};
    updateView({scale:nextScale,originX:center.x-world.x*nextScale,originY:center.y+world.y*nextScale});
    draw();
  };
  canvas.addEventListener("wheel",function(event){
    if(activeTab!=="2d")return;
    event.preventDefault();
    var size=canvasSize(),view=viewFor(size.width,size.height),screen=localPoint(event);
    var factor=event.deltaY<0?1.1:1/1.1;
    var nextScale=Math.min(240,Math.max(10,view.scale*factor));
    var world={x:(screen.x-view.originX)/view.scale,y:(view.originY-screen.y)/view.scale};
    updateView({scale:nextScale,originX:screen.x-world.x*nextScale,originY:screen.y+world.y*nextScale});
    draw();
  },{passive:false});
  canvas.addEventListener("pointerdown",function(event){
    if(activeTab!=="2d")return;
    if(event.button!==undefined&&event.button!==0)return;
    var size=canvasSize(),view=viewFor(size.width,size.height),screen=localPoint(event);
    var hitPoint=null;
    snapshot.objects2d.forEach(function(object){
      if(!object||object.visible===false||object.type!=="point"||object.kind!=="free")return;
      var point=mathLabPoint2D(snapshot.objects2d,object.id);if(!point)return;
      var sx=view.originX+point.x*view.scale,sy=view.originY-point.y*view.scale;
      if(Math.hypot(sx-screen.x,sy-screen.y)<=12)hitPoint={id:object.id,point:point};
    });
    drag={kind:hitPoint?"point":"pan",pointerId:event.pointerId,pointId:hitPoint?hitPoint.id:null,lastX:screen.x,lastY:screen.y,startX:screen.x,startY:screen.y,moved:false};
    try{canvas.setPointerCapture(event.pointerId);}catch(error){}
  });
  canvas.addEventListener("pointermove",function(event){
    if(activeTab!=="2d"||!drag||drag.pointerId!==event.pointerId)return;
    var size=canvasSize(),view=viewFor(size.width,size.height),screen=localPoint(event);
    var dx=screen.x-drag.lastX,dy=screen.y-drag.lastY;
    if(Math.hypot(screen.x-drag.startX,screen.y-drag.startY)>4)drag.moved=true;
    if(drag.kind==="point"&&drag.pointId){
      if(!drag.moved)return;
      var target=null;
      snapshot.objects2d.forEach(function(object){if(object&&object.id===drag.pointId)target=object;});
      if(target&&target.kind==="free"){
        target.x=(screen.x-view.originX)/view.scale;
        target.y=(view.originY-screen.y)/view.scale;
      }
    } else {
      updateView({scale:view.scale,originX:view.originX+dx,originY:view.originY+dy});
    }
    drag.lastX=screen.x;drag.lastY=screen.y;
    draw();
  });
  var endDrag=function(event){
    if(!drag||drag.pointerId!==event.pointerId)return;
    var size=canvasSize(),view=viewFor(size.width,size.height);
    if(!drag.moved){
      var screen=localPoint(event),hitPointId=null,hitObjectId=null;
      snapshot.objects2d.forEach(function(object){
        if(!object||object.visible===false)return;
        if(object.type!=="point"){return;}
        var point=mathLabPoint2D(snapshot.objects2d,object.id);
        if(!point)return;
        var sx=view.originX+point.x*view.scale,sy=view.originY-point.y*view.scale;
        if(Math.hypot(sx-screen.x,sy-screen.y)<=12)hitPointId=object.id;
      });
      if(!hitPointId){
        snapshot.objects2d.forEach(function(object){
          if(!object||object.visible===false||object.type==="point")return;
          if(mathLabHitObject2D(snapshot.objects2d,object,screen,view))hitObjectId=object.id;
        });
      }
      if(tool==="move"){
        selectedId=hitPointId||hitObjectId;
        wrap.setAttribute("data-selected-id",selectedId||"");
        draw();
      } else {
        applyToolClick({
          world:{x:(screen.x-view.originX)/view.scale,y:(view.originY-screen.y)/view.scale},
          pointId:hitPointId,objectId:hitObjectId
        });
      }
    }
    drag=null;
  };
  canvas.addEventListener("pointerup",endDrag);
  canvas.addEventListener("pointercancel",endDrag);
  draw();
  requestAnimationFrame(draw);
  wrap.setAttribute("data-math-lab-tab",activeTab);
  wrap.setAttribute("data-toolbar-state","collapsed");
  wrap.setAttribute("data-selected-id","");
  wrap.setAttribute("data-active-tool",tool);
  wrap.setAttribute("data-dock",MathLabDock.isAvailable()?"mounted":"unavailable");
  wrap.addEventListener("pointerdown",function(){selectedElementId=element.id;MathLabDock.select(element.id);});
  wrap.setAttribute("data-element-id",element.id);
  MathLabDock.attach({
    id:element.id,title:element.title,
    addAxis:function(axis){snapshot.objects3d=mathLabAddAxis(snapshot.objects3d,axis);activeTab="3d";hint="已建立 "+axis+" 轴";canvas.setAttribute("data-math-lab-tab","3d");draw();renderDock();},
    getTab:function(){return activeTab;},
    setTab:function(next){activeTab=next;pendingIds=[];selectedId=null;hint="";wrap.setAttribute("data-math-lab-tab",next);canvas.setAttribute("data-math-lab-tab",next);wrap.setAttribute("data-selected-id","");draw();renderDock();},
    getTool:function(){return tool;},
    setTool:function(next){tool=next;pendingIds=[];hint="";wrap.setAttribute("data-active-tool",next);draw();renderDock();},
    getPendingIds:function(){return pendingIds;},
    getHint:function(){return hint;},
    getShowGrid:function(){return snapshot.gridVisible!==false;},
    toggleGrid:function(){snapshot.gridVisible=snapshot.gridVisible===false;draw();renderDock();},
    zoomIn:function(){zoomBy(1.2);},
    zoomOut:function(){zoomBy(1/1.2);},
    resetView:function(){snapshot.view=null;draw();},
    resetExperiment:function(){
      var initial=MathLabDock.initial(element.content);
      if(initial){snapshot.objects2d=initial.objects2d;snapshot.objects3d=initial.objects3d;}
      selectedId=null;pendingIds=[];hint="";snapshot.view=null;
      wrap.setAttribute("data-selected-id","");
      draw();renderDock();
    },
    finishPending:finishPending,
    insertModel:function(id){
      var result=buildMathLabModel(id,snapshot.objects3d);
      if(result.objects.length===snapshot.objects3d.length)return;
      snapshot.objects3d=result.objects;
      activeTab="3d";pendingIds=[];selectedId=result.pointIds[0]||null;hint="已插入立体模型";
      if(String(element.title||"").indexOf("立体展示区 ")===0){var group=0;for(var gi=0;gi<deck.slides[index].elements.length;gi+=1){var candidate=deck.slides[index].elements[gi];if(candidate.kind==="mathLab"&&String(candidate.title||"").indexOf("立体展示区 ")===0){if(candidate.id===element.id)break;group+=1;}}snapshot.objects3d=mathLabLabelGroup(snapshot.objects3d,group);}
      wrap.setAttribute("data-math-lab-tab","3d");canvas.setAttribute("data-math-lab-tab","3d");
      wrap.setAttribute("data-selected-id",selectedId||"");
      draw();renderDock();
    },
    onStateChange:function(){renderDock();}
  });
  var renderDock=function(){MathLabDock.render();};
  if(selectedElementId===element.id)activeTab=snapshot.tab;
  wrap.setAttribute("data-math-lab-tab",activeTab);canvas.setAttribute("data-math-lab-tab",activeTab);draw();
  if(selectedElementId===element.id)MathLabDock.select(element.id);
  renderDock();
  return wrap;
}
function renderCoursewareSlide(slide){
  var box=document.createElement("div"); box.className="courseware-file";
  var type=slide.coursewareType||"other", url=slide.fileUrl||"";
  if(type==="image"&&url){var img=document.createElement("img");img.src=url;img.alt=slide.title||"课件图片";box.appendChild(img);}
  else if(type==="video"&&url){var video=document.createElement("video");video.src=url;video.controls=true;video.preload="metadata";box.appendChild(video);}
  else if(type==="pdf"&&url){var frame=document.createElement("iframe");frame.src=url;frame.title=slide.title||"PDF课件";box.appendChild(frame);}
  else {
    var heading=document.createElement("h2");heading.textContent=slide.title||"课件文件";box.appendChild(heading);
    var note=document.createElement("div");note.textContent=url?"当前格式请使用对应的本地软件打开。文件已随脱机课件一并嵌入。":"该页没有可离线打开的原始文件。";box.appendChild(note);
  }
  if(url){
    var actions=document.createElement("div");actions.className="file-actions";
    var a=document.createElement("a");a.className="action";a.href=url;a.download=slide.fileName||slide.title||"课件文件";a.textContent="保存原文件";actions.appendChild(a);
    if(type==="pdf"||type==="image"||type==="video"){var open=document.createElement("a");open.className="action";open.href=url;open.target="_blank";open.rel="noopener";open.textContent="新窗口打开";actions.appendChild(open);}
    box.appendChild(actions);
  }
  slideEl.appendChild(box);
}
function appendSupplementary(slide){
  if(slide.type!=="question" || !slide.questionSnapshot || !visibility.supplementary) return;
  var q=slide.questionSnapshot, wrap=document.createElement("div");
  wrap.style.cssText="position:absolute;left:5%;right:5%;bottom:3%;z-index:4;display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:13px";
  (q.boardImages||[]).forEach(function(src){var img=document.createElement("img");img.src=src;img.style.cssText="max-width:140px;max-height:90px;border:1px solid #cbd5e1;background:#fff";wrap.appendChild(img);});
  if(q.explanationVideo&&q.explanationVideo.fileUrl){var video=document.createElement("video");video.src=q.explanationVideo.fileUrl;video.controls=true;video.style.cssText="max-width:260px;max-height:110px";wrap.appendChild(video);}
  (q.links||[]).forEach(function(link){var a=document.createElement("a");a.href=link.url;a.target="_blank";a.rel="noopener";a.textContent=link.name||link.url;a.style.color="#a16207";wrap.appendChild(a);});
  slideEl.appendChild(wrap);
}
function renderSlide(){
  MathLabDock.reset();
  slideEl.innerHTML="";
  var slide=deck.slides[index];
  if(!slide){slideEl.innerHTML='<div class="empty">暂无课件页面</div>';updateUi();resizeCanvas();return;}
  slideEl.style.background=colorPreferences.pageBackgroundColor||slide.backgroundColor||"#fffef8";
  if(slide.type==="courseware"){renderCoursewareSlide(slide);}
  else {
    shownElements(slide).forEach(function(element){
      var node=document.createElement("div");node.className="element "+element.kind+(selectedElementId===element.id?" selected":"");node.setAttribute("data-element-id",element.id||"");styleElement(node,element);
      if(element.kind==="text"){
        if(element.href){var a=document.createElement("a");a.href=element.href;a.target="_blank";a.rel="noopener";appendRich(a,element.content);node.appendChild(a);}
        else appendRich(node,element.content);
      } else if(element.kind==="image"){
        var img=document.createElement("img");img.src=element.src;img.alt=element.alt||"";node.appendChild(img);
      } else if(element.kind==="geogebra"){
        var link=document.createElement("a");link.href=element.src;link.download=(element.title||"GeoGebra")+".ggb";
        link.textContent="下载 GeoGebra 课件："+(element.title||"GeoGebra");
        link.style.cssText="display:flex;align-items:center;justify-content:center;width:100%;height:100%;padding:12px;text-align:center;color:#1d4ed8;text-decoration:underline";
        node.appendChild(link);
      } else if(element.kind==="mathLab"){
        node.appendChild(renderMathLabEmbed(element));
      } else if(element.kind==="video"){
        var video=document.createElement("video");video.src=element.src;video.controls=true;video.preload="metadata";node.appendChild(video);
      } else if(element.kind==="audio"){
        var audio=document.createElement("audio");audio.src=element.src;audio.controls=true;audio.preload="metadata";node.appendChild(audio);
      }
      if(element.kind==="text")maskInlineAnswers(node,slide);
      slideEl.appendChild(node);
    });
    appendSupplementary(slide);
  }
  updateUi(); resizeCanvas(); redrawInk(); applyColors();
}
function surfaceKey(){
  var slide=deck.slides[index];
  return activeSurface==="board" ? boardAreas[activeBoardArea].id : "slide:"+(slide?slide.id:"none");
}
function currentStrokes(){
  if(activeSurface==="board") return boardAreas[activeBoardArea].strokes;
  var slide=deck.slides[index];if(!slide)return[];
  return inkBySlide[slide.id]||(inkBySlide[slide.id]=[]);
}
function setCurrentStrokes(value){
  if(activeSurface==="board"){boardAreas[activeBoardArea].strokes=value;return;}
  var slide=deck.slides[index];if(slide)inkBySlide[slide.id]=value;
}
function closePopups(except){
  ["eraserSettings","clearSettings","colorSettings"].forEach(function(id){if(id!==except)$(id).classList.add("hidden");});
  Object.keys(drawingPresets).forEach(function(id){var popup=$("settings-"+id);if(popup&&("settings-"+id)!==except)popup.classList.add("hidden");});
}
function togglePopup(id){var popup=$(id),open=popup.classList.contains("hidden");closePopups(open?id:null);popup.classList.toggle("hidden",!open);}
function updatePresetUi(){
  Object.keys(drawingPresets).forEach(function(id){
    var preset=drawingPresets[id],button=$(id),swatch=button&&button.querySelector(".swatch");
    if(swatch)swatch.style.backgroundColor=preset.color;
    if(button){button.classList.toggle("active",drawingMode===id);button.title=preset.label+" · "+preset.width+"px";}
  });
}
function buildPresetSettings(){
  Object.keys(drawingPresets).forEach(function(id){
    var preset=drawingPresets[id],popup=$("settings-"+id);if(!popup)return;
    popup.innerHTML='<div class="popup-row"><label>颜色</label><input class="preset-color" type="color" value="'+preset.color+'" aria-label="'+preset.label+'颜色"></div><div class="popup-row"><label>粗细</label><input class="preset-width" type="range" min="'+(preset.kind==="pen"?1:6)+'" max="'+(preset.kind==="pen"?12:36)+'" step="1" value="'+preset.width+'" aria-label="'+preset.label+'粗细"><span class="width-value">'+preset.width+'px</span></div>';
    popup.querySelector(".preset-color").addEventListener("input",function(event){preset.color=event.target.value;drawingMode=id;updateUi();});
    popup.querySelector(".preset-width").addEventListener("input",function(event){preset.width=Number(event.target.value);popup.querySelector(".width-value").textContent=preset.width+"px";drawingMode=id;updateUi();});
  });
  updatePresetUi();
}
function buildBoardTabs(){
  var tabs=$("boardTabs");tabs.innerHTML="";
  boardAreas.forEach(function(area,i){
    var button=document.createElement("button");button.type="button";button.className="board-tab"+(i===activeBoardArea?" active":"");button.textContent="书写区 "+(i+1);
    button.setAttribute("role","tab");button.setAttribute("aria-selected",i===activeBoardArea?"true":"false");
    button.addEventListener("click",function(){activeBoardArea=i;activeSurface="board";buildBoardTabs();resizeBoardCanvas();redrawBoard();updateUi();});
    tabs.appendChild(button);
  });
  boardCanvas.setAttribute("aria-label","板书 1书写区 "+(activeBoardArea+1));
  $("removeBoardArea").disabled=boardAreas.length<=1;
}
function updateUi(){
  var total=deck.slides.length;
  $("page").textContent=total?(index+1)+" / "+total:"0 / 0";
  $("prev").disabled=index<=0 && (!deck.slides[index] || (animationProgress[deck.slides[index].id]||0)<=0);
  $("next").disabled=!total;
  ["options","answer","analysis","supplementary"].forEach(function(key){
    var button=$("toggle"+key.charAt(0).toUpperCase()+key.slice(1));if(button)button.classList.toggle("active",!!visibility[key]);
  });
  Array.from(sidebar.children).forEach(function(node,i){node.classList.toggle("active",i===index);});
  updatePresetUi();
  $("selectTool").classList.toggle("active",drawingMode==="select");
  $("eraser").classList.toggle("active",drawingMode==="eraser");
  $("toggleBoard").classList.toggle("active",boardVisible);
  $("toggleBoard").setAttribute("aria-label",boardVisible?"收起板书":"打开板书");
  canvas.classList.toggle("enabled",drawingMode!=="none"&&drawingMode!=="select");
  $("undoEraser").disabled=!currentStrokes().some(function(stroke){return stroke.kind==="eraser";});
  $("undoClear").disabled=!clearUndoBySurface[surfaceKey()];
  var slide=deck.slides[index],selected=slide&&selectedElementId&&presentationElements(slide).find(function(item){return item.id===selectedElementId;});
  $("shrinkSelectedText").disabled=!selected||selected.kind!=="text";
  $("growSelectedText").disabled=!selected||selected.kind!=="text";
  Array.from(document.querySelectorAll(".eraser-size")).forEach(function(button){button.classList.toggle("active",Number(button.getAttribute("data-width"))===eraserWidth);});
}
function next(){
  var slide=deck.slides[index]; if(!slide)return;
  var steps=animationSteps(slide), progress=animationProgress[slide.id]||0;
  if(progress<steps.length){animationProgress[slide.id]=progress+1;renderSlide();return;}
  if(index<deck.slides.length-1){index++;activeSurface="slide";renderSlide();}
}
function prev(){
  var slide=deck.slides[index]; if(!slide)return;
  var progress=animationProgress[slide.id]||0;
  if(progress>0){animationProgress[slide.id]=progress-1;renderSlide();return;}
  if(index>0){index--;activeSurface="slide";renderSlide();}
}
function go(i){index=clamp(i,0,Math.max(0,deck.slides.length-1));activeSurface="slide";renderSlide();}
function buildSidebar(){
  sidebar.innerHTML="";
  deck.slides.forEach(function(slide,i){
    var button=document.createElement("button");button.type="button";button.className="thumb";
    button.innerHTML='<div class="thumb-number">第 '+(i+1)+' 页</div><div class="thumb-title">'+esc((slide.title||"").replace(/<[^>]*>/g,""))+'</div>';
    button.addEventListener("click",function(){go(i);});sidebar.appendChild(button);
  });
}
function toggleVisibility(key){visibility[key]=!visibility[key];renderSlide();}
function prepareContext(context,dpr){if(!context)return;context.setTransform(dpr,0,0,dpr,0,0);context.lineCap="round";context.lineJoin="round";}
function resizeCanvas(){
  var rect=slideEl.getBoundingClientRect(), parentRect=canvas.parentElement.getBoundingClientRect(), dpr=window.devicePixelRatio||1;
  canvas.style.left=(rect.left-parentRect.left)+"px";canvas.style.top=(rect.top-parentRect.top)+"px";canvas.style.width=rect.width+"px";canvas.style.height=rect.height+"px";
  canvas.width=Math.max(1,Math.round(rect.width*dpr));canvas.height=Math.max(1,Math.round(rect.height*dpr));prepareContext(ctx,dpr);
}
function resizeBoardCanvas(){
  if(!boardVisible)return;
  var rect=boardArea.getBoundingClientRect(),dpr=window.devicePixelRatio||1;
  boardCanvas.width=Math.max(1,Math.round(rect.width*dpr));boardCanvas.height=Math.max(1,Math.round(rect.height*dpr));prepareContext(boardCtx,dpr);
}
function canvasPoint(event,target){
  var rect=target.getBoundingClientRect();
  return {x:clamp((event.clientX-rect.left)/Math.max(1,rect.width),0,1),y:clamp((event.clientY-rect.top)/Math.max(1,rect.height),0,1)};
}
function drawStroke(context,target,stroke){
  if(!context||!stroke.points.length)return;
  var rect=target.getBoundingClientRect();context.save();context.beginPath();context.lineCap="round";context.lineJoin="round";
  if(stroke.kind==="eraser"){context.globalCompositeOperation="destination-out";context.globalAlpha=1;}
  else{context.globalCompositeOperation="source-over";context.globalAlpha=stroke.kind==="highlighter"?0.45:1;context.strokeStyle=stroke.color;}
  context.lineWidth=stroke.width;
  stroke.points.forEach(function(p,i){var x=p.x*rect.width,y=p.y*rect.height;if(i===0)context.moveTo(x,y);else context.lineTo(x,y);});
  if(stroke.points.length===1){var p=stroke.points[0],x=p.x*rect.width,y=p.y*rect.height;context.lineTo(x+0.01,y+0.01);}
  context.stroke();context.restore();
}
function redrawCanvas(context,target,list){
  if(!context)return;var rect=target.getBoundingClientRect();context.clearRect(0,0,rect.width,rect.height);list.forEach(function(stroke){drawStroke(context,target,stroke);});
}
function slideStrokes(){var slide=deck.slides[index];if(!slide)return[];return inkBySlide[slide.id]||(inkBySlide[slide.id]=[]);}
function redrawInk(){redrawCanvas(ctx,canvas,slideStrokes());}
function redrawBoard(){if(boardVisible)redrawCanvas(boardCtx,boardCanvas,boardAreas[activeBoardArea].strokes);}
function redrawAll(){redrawInk();redrawBoard();}
function beginDrawing(event,target,surface){
  if(drawingMode==="none"||drawingMode==="select")return;
  activeSurface=surface;drawing=true;
  var preset=drawingPresets[drawingMode],kind=drawingMode==="eraser"?"eraser":preset.kind;
  var stroke={kind:kind,color:preset?preset.color:"#111827",width:drawingMode==="eraser"?eraserWidth:preset.width,points:[canvasPoint(event,target)]};
  currentStrokes().push(stroke);target.setPointerCapture&&target.setPointerCapture(event.pointerId);updateUi();
}
function moveDrawing(event,target){
  if(!drawing||drawingMode==="none"||drawingMode==="select")return;
  var list=currentStrokes(),stroke=list[list.length-1];if(!stroke)return;stroke.points.push(canvasPoint(event,target));redrawAll();
}
function endDrawing(event,target){drawing=false;if(target.hasPointerCapture&&target.hasPointerCapture(event.pointerId))target.releasePointerCapture(event.pointerId);}
function bindDrawingCanvas(target,surface){
  target.addEventListener("pointerdown",function(event){beginDrawing(event,target,surface);});
  target.addEventListener("pointermove",function(event){moveDrawing(event,target);});
  target.addEventListener("pointerup",function(event){endDrawing(event,target);});
  target.addEventListener("pointercancel",function(event){endDrawing(event,target);});
}
function undoLastEraser(){
  var list=currentStrokes();for(var i=list.length-1;i>=0;i--){if(list[i].kind==="eraser"){list.splice(i,1);break;}}redrawAll();updateUi();
}
function clearCurrentSurface(){
  var list=currentStrokes();if(!list.length)return;clearUndoBySurface[surfaceKey()]=list.slice();setCurrentStrokes([]);redrawAll();updateUi();
}
function undoClear(){
  var key=surfaceKey(),previous=clearUndoBySurface[key];if(!previous)return;setCurrentStrokes(previous);delete clearUndoBySurface[key];redrawAll();updateUi();
}
function setBoardVisible(value){
  boardVisible=value;boardPanel.classList.toggle("hidden",!value);
  if(value){activeSurface="board";buildBoardTabs();requestAnimationFrame(function(){resizeBoardCanvas();redrawBoard();});}
  else activeSurface="slide";
  updateUi();
}
function toggleBoardFullscreen(){
  boardFullscreen=!boardFullscreen;boardPanel.classList.toggle("board-fullscreen",boardFullscreen);
  $("boardFullscreen").textContent=boardFullscreen?"退出全屏":"全屏";
  $("boardFullscreen").setAttribute("aria-label",boardFullscreen?"从左侧退出全屏板书 1":"从左侧全屏板书 1");
  requestAnimationFrame(function(){resizeBoardCanvas();redrawBoard();});
}
function downloadBoardScreenshot(){
  var rect=boardCanvas.getBoundingClientRect(),dpr=window.devicePixelRatio||1;
  var output=document.createElement("canvas");output.width=Math.max(1,Math.round(rect.width*dpr));output.height=Math.max(1,Math.round(rect.height*dpr));
  var out=output.getContext("2d");if(!out)return;
  out.fillStyle=colorPreferences.boardBackgroundColor;out.fillRect(0,0,output.width,output.height);out.drawImage(boardCanvas,0,0,output.width,output.height);
  var anchor=document.createElement("a");anchor.href=output.toDataURL("image/png");anchor.download="板书-1-"+(activeBoardArea+1)+".png";anchor.click();
}
function scaleSelectedText(factor){
  var slide=deck.slides[index];if(!slide||!selectedElementId)return;
  var selected=presentationElements(slide).find(function(item){return item.id===selectedElementId;});if(!selected||selected.kind!=="text")return;
  var map=textScaleOverrides[slide.id]||(textScaleOverrides[slide.id]=Object.create(null));
  map[selectedElementId]=clamp((map[selectedElementId]||1)*factor,0.5,3);renderSlide();
}
function applyColors(){
  slideEl.style.background=colorPreferences.pageBackgroundColor;boardArea.style.background=colorPreferences.boardBackgroundColor;
  Array.from(slideEl.querySelectorAll(".element.text")).forEach(function(node){node.style.color=colorPreferences.textColor;});
}
function resetColors(){
  colorPreferences={pageBackgroundColor:"#fffef8",textColor:"#111827",boardBackgroundColor:"#fffef8"};
  $("pageColor").value=colorPreferences.pageBackgroundColor;$("textColor").value=colorPreferences.textColor;$("boardColor").value=colorPreferences.boardBackgroundColor;renderSlide();applyColors();
}
function beginSelect(event){
  if(drawingMode!=="select")return;
  var node=event.target.closest&&event.target.closest(".element");if(!node||!slideEl.contains(node))return;
  var slide=deck.slides[index],elementId=node.getAttribute("data-element-id");
  selectedElementId=elementId||null;MathLabDock.select(selectedElementId);Array.from(slideEl.querySelectorAll(".element")).forEach(function(item){item.classList.toggle("selected",item===node);});updateUi();
  var rect=slideEl.getBoundingClientRect();
  selectDrag={node:node,slideId:slide.id,elementId:elementId||null,startX:event.clientX,startY:event.clientY,left:parseFloat(node.style.left)||0,top:parseFloat(node.style.top)||0,width:rect.width,height:rect.height};
  node.setPointerCapture&&node.setPointerCapture(event.pointerId);event.preventDefault();
}
function moveSelect(event){
  if(!selectDrag)return;
  var x=clamp(selectDrag.left+(event.clientX-selectDrag.startX)/Math.max(1,selectDrag.width)*100,0,95);
  var y=clamp(selectDrag.top+(event.clientY-selectDrag.startY)/Math.max(1,selectDrag.height)*100,0,95);
  selectDrag.node.style.left=x+"%";selectDrag.node.style.top=y+"%";
  if(selectDrag.elementId){var map=positionOverrides[selectDrag.slideId]||(positionOverrides[selectDrag.slideId]=Object.create(null));map[selectDrag.elementId]={x:x,y:y};}
}
function endSelect(){selectDrag=null;}
$("prev").addEventListener("click",prev);$("next").addEventListener("click",next);
$("toggleOptions").addEventListener("click",function(){toggleVisibility("options");});
$("toggleAnswer").addEventListener("click",function(){toggleVisibility("answer");});
$("toggleAnalysis").addEventListener("click",function(){toggleVisibility("analysis");});
$("toggleSupplementary").addEventListener("click",function(){toggleVisibility("supplementary");});
$("toggleSidebar").addEventListener("click",function(){sidebar.classList.toggle("hidden");});
$("fullscreen").addEventListener("click",function(){if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen&&document.documentElement.requestFullscreen();});
$("selectTool").addEventListener("click",function(){drawingMode=drawingMode==="select"?"none":"select";activeSurface="slide";closePopups();updateUi();});
Object.keys(drawingPresets).forEach(function(id){
  $(id).addEventListener("click",function(){drawingMode=drawingMode===id?"none":id;closePopups();updateUi();});
});
Array.from(document.querySelectorAll("[data-settings-for]")).forEach(function(button){button.addEventListener("click",function(event){event.stopPropagation();var id=button.getAttribute("data-settings-for");drawingMode=id;togglePopup("settings-"+id);updateUi();});});
$("eraser").addEventListener("click",function(){drawingMode=drawingMode==="eraser"?"none":"eraser";closePopups();updateUi();});
$("eraserSettingsToggle").addEventListener("click",function(event){event.stopPropagation();drawingMode="eraser";togglePopup("eraserSettings");updateUi();});
Array.from(document.querySelectorAll(".eraser-size")).forEach(function(button){button.addEventListener("click",function(){eraserWidth=Number(button.getAttribute("data-width"));drawingMode="eraser";updateUi();});});
$("undoEraser").addEventListener("click",undoLastEraser);
$("clearInk").addEventListener("click",clearCurrentSurface);
$("clearSettingsToggle").addEventListener("click",function(event){event.stopPropagation();togglePopup("clearSettings");updateUi();});
$("undoClear").addEventListener("click",undoClear);
$("toggleBoard").addEventListener("click",function(){setBoardVisible(!boardVisible);});
$("closeBoard").addEventListener("click",function(){setBoardVisible(false);});
$("boardFullscreen").addEventListener("click",toggleBoardFullscreen);
$("boardScreenshot").addEventListener("click",downloadBoardScreenshot);
$("addBoardArea").addEventListener("click",function(){boardAreas.push({id:"board-area-"+(boardAreas.length+1)+"-"+Date.now(),strokes:[]});activeBoardArea=boardAreas.length-1;activeSurface="board";buildBoardTabs();resizeBoardCanvas();redrawBoard();updateUi();});
$("removeBoardArea").addEventListener("click",function(){if(boardAreas.length<=1)return;boardAreas.splice(activeBoardArea,1);activeBoardArea=Math.max(0,Math.min(activeBoardArea,boardAreas.length-1));buildBoardTabs();resizeBoardCanvas();redrawBoard();updateUi();});
$("colorSettingsToggle").addEventListener("click",function(event){event.stopPropagation();togglePopup("colorSettings");});
[["pageColor","pageBackgroundColor"],["textColor","textColor"],["boardColor","boardBackgroundColor"]].forEach(function(pair){$(pair[0]).addEventListener("input",function(event){colorPreferences[pair[1]]=event.target.value;renderSlide();applyColors();});});
$("resetColors").addEventListener("click",resetColors);
$("fontSize").addEventListener("change",function(event){presentationFontSize=Number(event.target.value)||24;renderSlide();});
$("shrinkSelectedText").addEventListener("click",function(){scaleSelectedText(0.9);});
$("growSelectedText").addEventListener("click",function(){scaleSelectedText(1.1);});
slideEl.addEventListener("pointerdown",beginSelect);
slideEl.addEventListener("pointermove",moveSelect);
slideEl.addEventListener("pointerup",endSelect);
slideEl.addEventListener("pointercancel",endSelect);
bindDrawingCanvas(canvas,"slide");bindDrawingCanvas(boardCanvas,"board");
if(typeof ResizeObserver!=="undefined"){new ResizeObserver(function(){resizeBoardCanvas();redrawBoard();}).observe(boardPanel);}
window.addEventListener("resize",function(){resizeCanvas();resizeBoardCanvas();redrawAll();});
document.addEventListener("keydown",function(event){
  if(event.key==="ArrowRight"||event.key==="PageDown"||event.key===" "){event.preventDefault();next();}
  else if(event.key==="ArrowLeft"||event.key==="PageUp"){event.preventDefault();prev();}
  else if(event.key==="Home"){event.preventDefault();go(0);}
  else if(event.key==="End"){event.preventDefault();go(deck.slides.length-1);}
  else if(event.key.toLowerCase()==="f"){event.preventDefault();$("fullscreen").click();}
});
buildPresetSettings();buildBoardTabs();buildSidebar();MathLabDock.mount($("mathLabDock"));MathLabDock.setShowModels(mathLabSubject==="数学");renderSlide();
})();
</script>
</body>
</html>`;

  return { html, warnings: prepared.warnings };
}

export async function downloadOfflineLessonCourseware(
  courseware: LessonCourseware,
): Promise<OfflineCoursewareExportResult> {
  const { html, warnings } = await buildOfflineLessonCoursewareHtml(courseware);
  const fileName = `${safeFileStem(courseware.title)}-脱机课件.html`;
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const objectUrl = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = fileName;
    anchor.style.display = "none";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
  return { fileName, warnings };
}
