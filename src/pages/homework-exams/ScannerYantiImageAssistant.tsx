import { useRef, useState, type PointerEvent } from "react";
import { Button } from "@/components/ui/Button";
import { analyzeYantiGrid, type NormalizedScanRect, type ChoiceStripDirection } from "@/lib/scanner-choice-omr";
import { readNumberGrid } from "@/lib/scanner-omr";
import type { AnswerSheetScanStructure } from "@/types/scanner";

type Point = { x: number; y: number };
const rect = (a: Point, b: Point): NormalizedScanRect => ({
  x: Math.min(a.x, b.x), y: Math.min(a.y, b.y),
  width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y),
});

export function ScannerYantiImageAssistant({ fileId, schoolCode, structure, onAdopt }: {
  fileId: string; schoolCode?: string; structure?: AnswerSheetScanStructure | null; onAdopt: (number: string) => void;
}) {
  const image = useRef<HTMLImageElement>(null);
  const anchor = useRef<Point | null>(null);
  const [digits, setDigits] = useState(structure?.identity.digits || (schoolCode ? 6 : 8));
  const [direction, setDirection] = useState<ChoiceStripDirection>("vertical");
  const [crop, setCrop] = useState<NormalizedScanRect | null>(null);
  const [candidate, setCandidate] = useState<string | null>(null);
  const [error, setError] = useState("");
  const point = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const clamp = (value: number) => Math.max(0, Math.min(1, value));
    return { x: clamp((event.clientX - box.left) / box.width), y: clamp((event.clientY - box.top) / box.height) };
  };
  const clear = () => { setCrop(null); setCandidate(null); setError(""); };
  const finish = (event: PointerEvent<HTMLDivElement>) => {
    if (!anchor.current) return;
    const selection = rect(anchor.current, point(event));
    anchor.current = null;
    setCrop(selection);
    try {
      const source = image.current;
      if (!source?.naturalWidth) throw new Error("图像尚未加载");
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 3000 / Math.max(source.naturalWidth, source.naturalHeight));
      canvas.width = Math.round(source.naturalWidth * scale);
      canvas.height = Math.round(source.naturalHeight * scale);
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) throw new Error("无法读取图像");
      context.drawImage(source, 0, 0, canvas.width, canvas.height);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
      const number = structure
        ? readNumberGrid(pixels, structure.identity.region || selection, digits).digits
        : analyzeYantiGrid(pixels, selection, digits, direction);
      if (!number) throw new Error("存在未填、重填或不清晰的数字，请人工录入");
      setCandidate(structure ? structure.identity.prefix + number
        : digits === 6 ? "YT" + schoolCode + number : "YT" + number);
    } catch (cause) {
      setCandidate(null);
      setError(cause instanceof Error ? cause.message : "图像识别失败");
    }
  };
  return <section className="w-full space-y-2 rounded border border-ink-200 p-3" aria-label="学号或研题号图像识别">
    <p className="text-xs">{structure
      ? `${structure.identity.mode === "studentNo" ? "学号" : "研题号"} ${structure.identity.prefix || "无前缀"}：${structure.identity.region ? "按历史版面定位身份区，也可框选修正。" : "该历史版本没有位置记录，请框选四象限编码格；勿选下方数字图例。"}`
      : "框选完整数字填涂格（不含标题及列号）。核对打印的学校前缀及识别结果后再匹配学生。"}</p>
    <div className="flex gap-3 text-sm">
      <label>填涂位数 <select value={digits} disabled={Boolean(structure)} onChange={(event) => { setDigits(Number(event.target.value)); clear(); }}>
        {structure && <option value={structure.identity.digits}>{structure.identity.mode === "studentNo" ? "学号" : structure.identity.mode === "yantiSchool" ? "校内研题号" : "联考研题号"} {structure.identity.digits} 位</option>}
        {!structure && schoolCode && <option value={6}>校内六位（YT{schoolCode}）</option>}
        {!structure && [8, 9, 10, 11, 12].map((count) => <option key={count} value={count}>联考 {count} 位</option>)}
      </select></label>
      {!structure && <label>数字排列 <select value={direction} onChange={(event) => { setDirection(event.target.value as ChoiceStripDirection); clear(); }}>
        <option value="horizontal">每位一行</option><option value="vertical">每位一列</option>
      </select></label>}
    </div>
    <div className="relative w-full max-w-2xl touch-none select-none cursor-crosshair"
      onPointerDown={(event) => { if (event.button !== 0) return; clear(); anchor.current = point(event); event.currentTarget.setPointerCapture(event.pointerId); }}
      onPointerMove={(event) => { if (anchor.current) setCrop(rect(anchor.current, point(event))); }}
      onPointerUp={finish} onPointerCancel={() => { anchor.current = null; clear(); }}>
      <img ref={image} src={"/api/files/" + encodeURIComponent(fileId)} alt="学号或研题号识别扫描原图" draggable={false} className="block w-full h-auto" />
      {structure?.identity.region && <div className="absolute border-2 border-emerald-600 pointer-events-none" data-testid="snapshot-identity-region" style={{ left: structure.identity.region.x * 100 + "%", top: structure.identity.region.y * 100 + "%", width: structure.identity.region.width * 100 + "%", height: structure.identity.region.height * 100 + "%" }} />}
      {crop && <div className="absolute border-2 border-sky-600 bg-sky-400/20 pointer-events-none" style={{ left: crop.x * 100 + "%", top: crop.y * 100 + "%", width: crop.width * 100 + "%", height: crop.height * 100 + "%" }} />}
    </div>
    {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
    {candidate && <div className="flex gap-2 items-center"><span className="font-mono">{candidate}</span><Button size="sm" onClick={() => onAdopt(candidate)}>核对后采用</Button></div>}
  </section>;
}
