import type { Question } from "../../src/types/index.js";
import { db } from "../runtime-db.js";
import { sameQuestionIds } from "./sameQuestion.js";

interface SimilarQuestionPair {
  id: string;
  leftQuestionId: string;
  rightQuestionId: string;
}

function pair(a: string, b: string): SimilarQuestionPair {
  const [leftQuestionId, rightQuestionId] = [a, b].sort();
  return { id: JSON.stringify([leftQuestionId, rightQuestionId]), leftQuestionId, rightQuestionId };
}

export function linkSimilarQuestions(a: string, b: string): void {
  if (a === b) return;
  const relation = pair(a, b);
  db.update("similarQuestionPairs", (pairs: SimilarQuestionPair[] = []) =>
    pairs.some((p) => p.id === relation.id) ? pairs : [...pairs, relation]);
}

export function remapSimilarQuestions(source: string, target: string): void {
  db.update("similarQuestionPairs", (pairs: SimilarQuestionPair[] = []) => {
    const mapped = pairs.map((p) => pair(
      p.leftQuestionId === source ? target : p.leftQuestionId,
      p.rightQuestionId === source ? target : p.rightQuestionId,
    )).filter((p) => p.leftQuestionId !== p.rightQuestionId);
    return [...new Map(mapped.map((p) => [p.id, p])).values()];
  });
}

/** Similarity is symmetric, but not transitive. Only actual training (or an
 * identical question) can trigger exclusion of a directly related question. */
export function similarTrainingExclusions(answeredIds: Iterable<string>, questions: Question[]): Set<string> {
  const trained = sameQuestionIds(answeredIds, questions);
  const related = new Set<string>();
  for (const p of (db.read("similarQuestionPairs") || []) as SimilarQuestionPair[]) {
    if (trained.has(p.leftQuestionId)) related.add(p.rightQuestionId);
    if (trained.has(p.rightQuestionId)) related.add(p.leftQuestionId);
  }
  return sameQuestionIds(related, questions);
}
