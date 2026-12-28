import { createCanvas } from "@napi-rs/canvas";
import { randomUUID } from "node:crypto";
import type { ExamPaper, Lecture, Question } from "../../src/types/index.js";
import type { StoredFile } from "../types.js";
import { db } from "../runtime-db.js";
import { lectureAnswerSheetQuestions, orderAnswerSheetQuestions, paperAnswerSheetQuestions } from "../../src/lib/answer-sheet-structure.js";

export interface AnswerSheetThumbnailQuestion {
  type: Question["type"];
  options?: string[];
}

/** A lightweight visual index, not a replacement for the printable sheet or recognition snapshot. */
export function renderAnswerSheetThumbnail(title: string, questions: readonly AnswerSheetThumbnailQuestion[]): Buffer {
  const canvas = createCanvas(640, 360);
  const context = canvas.getContext("2d");
  context.fillStyle = "#f4f3ef";
  context.fillRect(0, 0, 640, 360);
  context.fillStyle = "#ffffff";
  context.fillRect(22, 16, 596, 328);
  context.strokeStyle = "#dedbd2";
  context.strokeRect(22.5, 16.5, 595, 327);
  context.fillStyle = "#282725";
  context.font = "bold 17px \"Noto Sans CJK SC\", \"Microsoft YaHei\", sans-serif";
  context.fillText(title.replace(/<[^>]+>/g, "").slice(0, 32), 44, 48, 552);
  context.fillStyle = "#8a7a55";
  context.font = "11px \"Noto Sans CJK SC\", \"Microsoft YaHei\", sans-serif";
  context.fillText(`答题卡 · ${questions.length} 题`, 44, 70);
  const columns = 3;
  const rows = 6;
  for (let index = 0; index < Math.min(questions.length, columns * rows); index++) {
    const question = questions[index];
    const x = 44 + (index % columns) * 184;
    const y = 100 + Math.floor(index / columns) * 36;
    context.fillStyle = "#57544e";
    context.font = "11px sans-serif";
    context.fillText(`${index + 1}.`, x, y + 7);
    const choice = ["single", "multiple", "judge"].includes(question.type);
    const count = choice ? Math.max(2, Math.min(6, question.options?.length || (question.type === "judge" ? 2 : 4))) : 1;
    for (let option = 0; option < count; option++) {
      const left = x + 24 + option * 24;
      if (choice) {
        context.strokeStyle = "#99958b";
        context.strokeRect(left, y - 3, 16, 12);
        context.fillStyle = "#8a867e";
        context.font = "8px sans-serif";
        context.fillText(String.fromCharCode(65 + option), left + 4, y + 6);
      } else {
        context.strokeStyle = "#c9c5bb";
        context.beginPath(); context.moveTo(x + 24, y + 9); context.lineTo(x + 146, y + 9); context.stroke();
      }
    }
  }
  context.fillStyle = "#a7a298";
  context.font = "10px \"Noto Sans CJK SC\", \"Microsoft YaHei\", sans-serif";
  if (questions.length > columns * rows) context.fillText(`其余 ${questions.length - columns * rows} 题…`, 44, 326);
  context.textAlign = "right";
  context.fillText("研题台", 594, 326);
  return canvas.toBuffer("image/png");
}

function thumbnailQuestions(document: ExamPaper | Lecture, type: "paper" | "lecture"): AnswerSheetThumbnailQuestion[] {
  const snapshots = (db.read("answerSheetSnapshots") || []) as Array<{ documentId: string; revisionId?: string; questions: AnswerSheetThumbnailQuestion[] }>;
  const snapshot = snapshots.find((item) => item.documentId === document.id && item.revisionId === document.answerSheetRevisionId);
  if (snapshot) return snapshot.questions;
  if (type === "paper") {
    const paper = document as ExamPaper;
    return orderAnswerSheetQuestions(paperAnswerSheetQuestions(paper.questions || [], paper.contentBlocks),
      { layoutMode: paper.layoutMode, projects: paper.projects, questionTypeOrder: paper.questionTypeOrder });
  }
  const lecture = document as Lecture;
  const needed = new Set<string>();
  const walk = (sections: Lecture["sections"]): void => {
    for (const section of sections || []) { if (section.questionId) needed.add(section.questionId); walk(section.children || []); }
  };
  walk(lecture.sections);
  const bankQuestions = (db.read("questions") || []) as Question[];
  const questions = new Map(bankQuestions.filter((item) => needed.has(item.id)).map((item) => [item.id, item]));
  return lectureAnswerSheetQuestions(lecture.sections || [], questions);
}

/** Publishing must succeed even if optional image storage or native canvas is unavailable. */
export async function generateAnswerSheetCover(document: ExamPaper | Lecture, type: "paper" | "lecture"): Promise<string | undefined> {
  try {
    // Do not create a new recognition/layout snapshot just for a thumbnail.
    const questions = thumbnailQuestions(document, type);
    const id = randomUUID();
    const png = renderAnswerSheetThumbnail(document.title, questions);
    const file: StoredFile = { id, ownerId: document.teacherId, schoolId: document.schoolId,
      originalName: `answer-sheet-${id}.png`, mimeType: "image/png", size: png.length,
      storageName: `${id}.png`, createdAt: new Date().toISOString() };
    await db.saveGeneratedCover(file, png);
    return `/api/files/${id}`;
  } catch (error) {
    console.warn("答题卡缩略图生成失败，保留实时预览降级", error instanceof Error ? error.message : error);
    return undefined;
  }
}
