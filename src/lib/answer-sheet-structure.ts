import type {
  ExamPaperProject,
  ExamPaperQuestion,
  LectureSection,
  QuestionType,
} from "../types/index.js";

/**
 * 答题卡版面结构的纯函数。服务端与前端共用同一份顺序规则，保证“固化时的版面”
 * 与“打印出来的版面”完全一致；因此本模块只使用相对路径导入，可被 Node 服务直接加载。
 */

export interface AnswerSheetStructureQuestion {
  id: string;
  questionId?: string;
  projectId?: string;
  label?: string;
  type: QuestionType;
  stem: string;
  options?: string[];
  score?: number;
  answer?: string;
}

export interface AnswerSheetStructureProject {
  id: string;
  name: string;
}

export const DEFAULT_ANSWER_SHEET_TYPE_ORDER: readonly string[] = [
  "single", "multiple", "judge", "short", "conceptFill", "essay", "comprehensive",
];

/** 与试卷编辑页一致：未分组题目在前，其余按项目顺序排列。 */
export function orderQuestionsByProjects(
  questions: readonly AnswerSheetStructureQuestion[],
  projects: readonly AnswerSheetStructureProject[],
): AnswerSheetStructureQuestion[] {
  const ids = new Set(projects.map((project) => project.id));
  const ungrouped = questions.filter((question) => !question.projectId || !ids.has(question.projectId));
  return [
    ...ungrouped,
    ...projects.flatMap((project) => questions.filter((question) => question.projectId === project.id)),
  ];
}

/** 与试卷编辑页一致：按题型分组，题型顺序取自定义顺序后接默认顺序。 */
export function orderQuestionsByTypes(
  questions: readonly AnswerSheetStructureQuestion[],
  order: readonly string[] = DEFAULT_ANSWER_SHEET_TYPE_ORDER,
): AnswerSheetStructureQuestion[] {
  const groups = new Map<string, AnswerSheetStructureQuestion[]>();
  for (const question of questions) {
    const list = groups.get(question.type) || [];
    list.push(question);
    groups.set(question.type, list);
  }
  const orderedTypes = new Set([...order, ...DEFAULT_ANSWER_SHEET_TYPE_ORDER, ...groups.keys()]);
  return [...orderedTypes].filter((type) => groups.has(type)).flatMap((type) => groups.get(type) || []);
}

export function orderAnswerSheetQuestions(
  questions: readonly AnswerSheetStructureQuestion[],
  layout: { layoutMode?: "grouped" | "flat"; projects?: readonly AnswerSheetStructureProject[]; questionTypeOrder?: readonly string[] },
): AnswerSheetStructureQuestion[] {
  return layout.layoutMode === "flat"
    ? orderQuestionsByProjects(questions, layout.projects || [])
    : orderQuestionsByTypes(questions, layout.questionTypeOrder);
}

/** 试卷题目在答题卡上的显示编号标签（来自拆解稿的自定义题号）。 */
export function paperQuestionLabels(
  contentBlocks: readonly { type: string; examPaperQuestionId?: string; customLabel?: string }[] | undefined,
): Map<string, string | undefined> {
  const labels = new Map<string, string | undefined>();
  for (const block of contentBlocks || []) {
    if (block.type === "question" && block.examPaperQuestionId) {
      labels.set(block.examPaperQuestionId, block.customLabel);
    }
  }
  return labels;
}

export function paperAnswerSheetQuestions(
  questions: readonly ExamPaperQuestion[],
  contentBlocks: Parameters<typeof paperQuestionLabels>[0],
): AnswerSheetStructureQuestion[] {
  const labels = paperQuestionLabels(contentBlocks);
  return questions.map((question) => ({
    id: question.id,
    questionId: question.questionId,
    projectId: question.projectId,
    label: labels.get(question.id),
    type: question.type,
    stem: question.stem,
    options: question.options,
    score: question.score,
    answer: question.answer,
  }));
}

export interface FlattenedLectureSection {
  section: LectureSection;
  projectId?: string;
}

/** 与讲义答题卡页面一致：按栏目（chapter）归属展开所有题目小节。 */
export function flattenLectureQuestionSections(
  sections: readonly LectureSection[],
  projectId?: string,
): FlattenedLectureSection[] {
  return sections.flatMap((section) => [
    ...(section.type === "question" ? [{ section, projectId }] : []),
    ...flattenLectureQuestionSections(
      section.children || [],
      section.type === "chapter" && !projectId ? section.id : projectId,
    ),
  ]);
}

export function lectureAnswerSheetProjects(sections: readonly LectureSection[]): AnswerSheetStructureProject[] {
  return sections.filter((section) => section.type === "chapter").map((section) => ({ id: section.id, name: section.title }));
}

export function lectureAnswerSheetLayoutMode(sections: readonly LectureSection[]): "grouped" | "flat" {
  return sections.some((section) => section.type === "chapter") ? "flat" : "grouped";
}

/** 讲义题目在答题卡上的结构；题干与选项优先取题库快照，缺失时回退到小节内容。 */
export function lectureAnswerSheetQuestions(
  sections: readonly LectureSection[],
  questionsById: ReadonlyMap<string, { type: QuestionType; stem: string; options?: string[]; score?: number; answer?: string }>,
): AnswerSheetStructureQuestion[] {
  return flattenLectureQuestionSections(sections).map(({ section, projectId }) => {
    const question = section.questionId ? questionsById.get(section.questionId) : undefined;
    return {
      id: section.id,
      questionId: section.questionId,
      projectId,
      label: section.customLabel,
      type: question?.type || "essay",
      stem: question?.stem || section.content || section.title,
      options: question?.options,
      score: question?.score,
      answer: question?.answer,
    };
  });
}

export function examPaperProjects(projects: readonly ExamPaperProject[] | undefined): AnswerSheetStructureProject[] {
  return (projects || []).map((project) => ({ id: project.id, name: project.name }));
}
