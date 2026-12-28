import type {
  Courseware,
  DocumentRecord,
  ExamPaper,
  Lecture,
  Material,
} from "../../src/types/index.js";

/** 列表只保留卡片需要的短文本；原始正文仍由详情接口返回。 */
export const RESOURCE_CONTENT_PREVIEW_LENGTH = 240;

function preview(value: string | undefined): string {
  if (typeof value !== "string") return "";
  return value.length > RESOURCE_CONTENT_PREVIEW_LENGTH
    ? `${value.slice(0, RESOURCE_CONTENT_PREVIEW_LENGTH)}…`
    : value;
}

export function projectLectureListItem(lecture: Lecture): Lecture {
  const { sections, contentBlocks, annotationSummary: _annotationSummary, ...summary } = lecture;
  return {
    ...summary,
    sections: [],
    contentBlocks: undefined,
    sectionCount: lecture.sectionCount ?? sections.length,
  };
}

export function projectPaperListItem(paper: ExamPaper): ExamPaper {
  const { questions, contentBlocks, annotationSummary: _annotationSummary, ...summary } = paper;
  return {
    ...summary,
    questions: [],
    contentBlocks: undefined,
    questionCount: paper.questionCount ?? questions.length,
  };
}

export function projectCoursewareListItem(courseware: Courseware): Courseware {
  return { ...courseware, content: preview(courseware.content), contentPreview: preview(courseware.content) };
}

function mathLabSummary(content: string): string {
  try {
    const value = JSON.parse(content) as {
      geometry2d?: { objects?: unknown[] };
      geometry3d?: { objects?: unknown[] };
    };
    const count2d = value.geometry2d?.objects?.length || 0;
    const count3d = value.geometry3d?.objects?.length || 0;
    if (!count2d && !count3d) return "空白数学实验素材";
    return [count2d ? `平面几何 ${count2d} 个对象` : "", count3d ? `立体几何 ${count3d} 个对象` : ""]
      .filter(Boolean).join(" · ");
  } catch {
    return "数学实验素材";
  }
}

export function projectMaterialListItem(material: Material): Material {
  // 数学实验的完整 JSON 只用于生成一句话摘要，不属于列表正文。
  const contentPreview = material.type === "mathLab"
    ? material.type === "mathLab" ? mathLabSummary(material.content) : preview(material.content)
    : preview(material.content);
  return { ...material, content: contentPreview, contentPreview };
}

export function projectDocumentListItem(document: DocumentRecord): DocumentRecord {
  return { ...document, sections: [], sectionCount: document.sectionCount ?? document.sections.length };
}

export function projectResourceListItem<T extends Lecture | ExamPaper | Courseware | Material | DocumentRecord>(
  collection: "lectures" | "examPapers" | "coursewares" | "materials" | "documents",
  resource: T,
): T {
  switch (collection) {
    case "lectures": return projectLectureListItem(resource as Lecture) as T;
    case "examPapers": return projectPaperListItem(resource as ExamPaper) as T;
    case "coursewares": return projectCoursewareListItem(resource as Courseware) as T;
    case "materials": return projectMaterialListItem(resource as Material) as T;
    case "documents": return projectDocumentListItem(resource as DocumentRecord) as T;
  }
}
