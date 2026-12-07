import type { StudentAnswerDetail, DateRange } from "@/services/analytics";
import type { AnswerScore, Chapter, HomeworkKnowledgeRecord, KnowledgePoint, Question } from "@/types";
import type { StudentQuestionDirectory } from "./StudentDirectoryQuestionsModal";
import { expandSelectedDirectoryIds } from "./student-learning-questions";

export type TrackingNode = StudentQuestionDirectory & { prerequisite: boolean; shared: number };
export type TrackingEvent = { date: string; score: AnswerScore };
export type TrackingStats = { total: number; correct: number; pending: number; rate: number | null };

export function trackingKey(node: StudentQuestionDirectory) {
  return `${node.view}:${node.id}`;
}

export function trackingDay(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}

export function buildTrackingNetwork(
  center: StudentQuestionDirectory, chapters: Chapter[], points: KnowledgePoint[], questions: Question[],
): TrackingNode[] {
  const nodes = new Map<string, TrackingNode>();
  const add = (view: StudentQuestionDirectory["view"], id: string, prerequisite: boolean, shared: number) => {
    const item = (view === "chapter" ? chapters : points).find((node) => node.id === id);
    const key = trackingKey({ view, id, name: "" });
    if (!item || key === trackingKey(center)) return;
    const previous = nodes.get(key);
    nodes.set(key, { view, id, name: item.name, prerequisite: prerequisite || !!previous?.prerequisite, shared: shared + (previous?.shared ?? 0) });
  };
  const directory = center.view === "chapter" ? chapters : points;
  const descendants = expandSelectedDirectoryIds(directory, new Set([center.id]));
  for (const prerequisite of directory.find((node) => node.id === center.id)?.prerequisites ?? []) {
    add(prerequisite.type, prerequisite.id, true, 0);
  }
  for (const question of questions) {
    const ids = center.view === "chapter" ? question.chapterIds : question.knowledgePointIds;
    if (!ids.some((id) => descendants.has(id))) continue;
    for (const id of new Set(question.chapterIds)) {
      if (center.view !== "chapter" || !descendants.has(id)) add("chapter", id, false, 1);
    }
    for (const id of new Set(question.knowledgePointIds)) {
      if (center.view !== "knowledge" || !descendants.has(id)) add("knowledge", id, false, 1);
    }
  }
  return [...nodes.values()].sort((a, b) => Number(b.prerequisite) - Number(a.prerequisite) || b.shared - a.shared || a.name.localeCompare(b.name, "zh-CN"));
}

export function buildTrackingEvents(
  nodes: StudentQuestionDirectory[], chapters: Chapter[], points: KnowledgePoint[],
  answers: StudentAnswerDetail[], homework: HomeworkKnowledgeRecord[], range?: DateRange,
): Map<string, TrackingEvent[]> {
  const events = new Map<string, TrackingEvent[]>();
  const chapterTargets = new Map<string, string[]>();
  const pointTargets = new Map<string, string[]>();
  for (const node of nodes) {
    const key = trackingKey(node);
    events.set(key, []);
    const targets = node.view === "chapter" ? chapterTargets : pointTargets;
    const descendants = expandSelectedDirectoryIds(node.view === "chapter" ? chapters : points, new Set([node.id]));
    for (const id of descendants) {
      const keys = targets.get(id) ?? [];
      keys.push(key);
      targets.set(id, keys);
    }
  }
  const add = (keys: Set<string>, timestamp: string, score: AnswerScore) => {
    const time = new Date(timestamp).getTime();
    if (!Number.isFinite(time) || (range?.start && time < Date.parse(range.start)) || (range?.end && time > Date.parse(range.end))) return;
    const date = trackingDay(timestamp);
    for (const key of keys) events.get(key)?.push({ date, score });
  };
  for (const { record, question } of answers) {
    if (!question) continue;
    const keys = new Set([
      ...question.chapterIds.flatMap((id) => chapterTargets.get(id) ?? []),
      ...question.knowledgePointIds.flatMap((id) => pointTargets.get(id) ?? []),
    ]);
    add(keys, record.answeredAt, record.score ?? (record.isCorrect ? "correct" : "wrong"));
  }
  for (const record of homework) {
    add(new Set(pointTargets.get(record.knowledgePointId) ?? []), record.updatedAt, record.status);
  }
  for (const list of events.values()) list.sort((a, b) => a.date.localeCompare(b.date));
  return events;
}

export function trackingStats(events: TrackingEvent[], through: string): TrackingStats {
  let total = 0, correct = 0, pending = 0;
  for (const event of events) {
    if (event.date > through) break;
    if (event.score === "done") pending++;
    else {
      total++;
      if (event.score === "correct") correct++;
    }
  }
  return { total, correct, pending, rate: total ? correct / total : null };
}

export function trackingSeries(events: TrackingEvent[], dates: string[]): TrackingStats[] {
  let index = 0, total = 0, correct = 0, pending = 0;
  return dates.map((date) => {
    while (index < events.length && events[index].date <= date) {
      const { score } = events[index++];
      if (score === "done") pending++;
      else {
        total++;
        if (score === "correct") correct++;
      }
    }
    return { total, correct, pending, rate: total ? correct / total : null };
  });
}
