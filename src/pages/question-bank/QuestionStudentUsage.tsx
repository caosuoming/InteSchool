import { useEffect, useState } from "react";
import { analyticsService } from "@/services/analytics";
import { formatDate } from "@/lib/service-utils";
import type { QuestionStudentUsage as Usage } from "@/types";

export function QuestionStudentUsage({ questionId }: { questionId: string }) {
  const [records, setRecords] = useState<Usage[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    analyticsService.listQuestionStudentUsage(questionId).then(
      (result) => { if (active) setRecords(result); },
      () => { if (active) setFailed(true); },
    );
    return () => { active = false; };
  }, [questionId]);

  const groups = new Map<string, Usage[]>();
  for (const record of records || []) {
    const time = formatDate(record.answeredAt, true);
    const group = groups.get(time) || [];
    group.push(record);
    groups.set(time, group);
  }

  return (
    <section className="border-t border-ink-200 pt-3 space-y-2" aria-label="学生使用记录">
      <h3 className="text-sm font-medium text-ink-700">学生使用记录</h3>
      {failed ? <p className="text-xs text-ink-500">学生使用记录加载失败，请重新打开查看。</p>
        : records === null ? <p className="text-xs text-ink-500">正在加载…</p>
        : records.length === 0 ? <p className="text-xs text-ink-500">暂无学生使用记录</p>
        : <table className="w-full table-fixed text-xs text-left">
          <thead className="text-ink-500">
            <tr><th className="w-36 pb-2 font-medium">使用时间</th><th className="pb-2 font-medium">学生及得分率</th></tr>
          </thead>
          <tbody className="divide-y divide-ink-100">
            {[...groups].map(([time, students]) => {
              const entries = students.map((student) => `${student.studentName}（${student.scoreRate === null ? "已做，未评分" : `${Math.round(student.scoreRate * 100)}%`}）`).join("、");
              return <tr key={time} className="align-top">
                <td className="py-2 text-ink-500 tabular-nums">{time}</td>
                <td className="py-2 text-ink-700">
                  {students.length === 1 ? entries : <details className="group">
                    <summary className="flex cursor-pointer items-center gap-1 list-none">
                      <span className="min-w-0 flex-1 truncate group-open:hidden">{entries}</span>
                      <span className="shrink-0 text-gold-700 group-open:hidden">展开</span>
                      <span className="text-gold-700 hidden group-open:inline">收起</span>
                    </summary>
                    <div className="mt-1 break-words">{entries}</div>
                  </details>}
                </td>
              </tr>;
            })}
          </tbody>
        </table>}
    </section>
  );
}
