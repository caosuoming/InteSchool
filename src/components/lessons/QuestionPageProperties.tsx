import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { analyticsService } from "@/services/analytics";
import { knowledgeService } from "@/services/knowledge";
import type { AnswerRecord, Question, Student, TreeNode } from "@/types";

function names(tree: TreeNode, result: Record<string, string> = {}): Record<string, string> {
  result[tree.id] = tree.name;
  for (const child of tree.children || []) names(child, result);
  return result;
}

export function QuestionPageProperties({ question, teacherId, students, onEdit }: {
  question: Question; teacherId: string; students: Student[]; onEdit: () => void;
}) {
  const [labels, setLabels] = useState<Record<string, string>>({});
  const [records, setRecords] = useState<AnswerRecord[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    setLabels({});
    void Promise.allSettled([
      () => knowledgeService.getChapterTree(teacherId, false),
      () => knowledgeService.getKnowledgeTree(teacherId, false),
      () => knowledgeService.getMethodTree(teacherId, false),
    ].map(async (load) => names(await load()))).then((results) => {
      if (active) setLabels(Object.assign({}, ...results.flatMap((result) => result.status === "fulfilled" ? [result.value] : [])));
    });
    return () => { active = false; };
  }, [teacherId]);
  useEffect(() => {
    let active = true;
    setRecords(null);
    setFailed(false);
    void (async () => {
      try {
        const result = await analyticsService.listAnswerRecordsByQuestion(question.id);
        if (active) setRecords(result);
      } catch {
        if (active) setFailed(true);
      }
    })();
    return () => { active = false; };
  }, [question.id]);

  const studentIds = new Set(students.map((student) => student.id));
  const done = new Set<string>();
  const scored = new Map<string, AnswerRecord>();
  for (const record of records || []) {
    if (!studentIds.has(record.studentId)) continue;
    done.add(record.studentId);
    if (record.score === "done") continue;
    const previous = scored.get(record.studentId);
    if (!previous || Date.parse(record.answeredAt) >= Date.parse(previous.answeredAt)) scored.set(record.studentId, record);
  }
  const rate = (record: AnswerRecord) => {
    if (record.maxScore && record.earnedScore !== undefined) return record.earnedScore / record.maxScore;
    const score = record.score || (record.isCorrect ? "correct" : "wrong");
    return score === "correct" ? 1 : score === "partial" ? 0.5 : 0;
  };
  const percent = (value: number) => `${Math.round(value * 100)}%`;
  const groups = [
    ["章节课", question.chapterIds || []],
    ["知识点", question.knowledgePointIds || []],
    ["思想方法", question.thoughtMethodIds || []],
  ] as const;
  return (
    <section className="space-y-3 border-t border-ink-100 pt-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-ink-700">题目知识标签</span>
        <Button variant="outline" size="sm" onClick={onEdit}>编辑知识标签</Button>
      </div>
      {groups.map(([title, ids]) => (
        <div key={title} className="space-y-1">
          <div className="text-xs text-ink-500">{title}</div>
          <div className="flex flex-wrap gap-1">
            {ids.length ? ids.map((id) => <span key={id} className="rounded bg-mist px-2 py-1 text-xs text-ink-700">{labels[id] || "未解析标签"}</span>) : <span className="text-xs text-ink-400">未设置</span>}
          </div>
        </div>
      ))}
      <div className="border-t border-ink-100 pt-3 text-xs text-ink-600">
        <div className="mb-2 font-medium text-ink-700">答题情况（我的学生）</div>
        {failed ? <div>答题记录加载失败</div> : records === null ? <div>正在加载答题记录…</div> : <>
          <div>已做 {done.size} 人 · 得分率 {scored.size ? percent([...scored.values()].reduce((sum, record) => sum + rate(record), 0) / scored.size) : "暂无评分"}</div>
          <div className="mt-2 max-h-64 space-y-1 overflow-auto">
            {students.filter((student) => done.has(student.id)).map((student) => (
              <div key={student.id} className="flex justify-between gap-2 rounded bg-mist px-2 py-1">
                <span>{student.name}</span><span>{scored.has(student.id) ? percent(rate(scored.get(student.id)!)) : "已做（未评分）"}</span>
              </div>
            ))}
          </div>
        </>}
      </div>
    </section>
  );
}
