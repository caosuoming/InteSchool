import { useId, useMemo, useState } from "react";
import type { DateRange, StudentAnswerDetail } from "@/services/analytics";
import type { Chapter, HomeworkKnowledgeRecord, KnowledgePoint, Question } from "@/types";
import type { StudentQuestionDirectory } from "./StudentDirectoryQuestionsModal";
import { buildTrackingEvents, buildTrackingNetwork, trackingDay, trackingKey, trackingSeries, trackingStats, type TrackingStats } from "./student-learning-tracking";

interface Props {
  directory: StudentQuestionDirectory;
  chapters: Chapter[];
  knowledgePoints: KnowledgePoint[];
  questions: Question[];
  answers: StudentAnswerDetail[];
  homework: HomeworkKnowledgeRecord[];
  range?: DateRange;
  loading: boolean;
  incomplete: boolean;
  onNavigate: (directory: StudentQuestionDirectory) => void;
}

const EMPTY: TrackingStats = { total: 0, correct: 0, pending: 0, rate: null };
function color(stats: TrackingStats) {
  return stats.rate === null ? stats.pending ? "#99f6e4" : "#e5e7eb" : stats.rate >= .8 ? "#86efac" : stats.rate >= .6 ? "#fde68a" : "#fca5a5";
}
function label(stats: TrackingStats) {
  return stats.rate === null ? stats.pending ? "已做待评" : "未训练" : `${Math.round(stats.rate * 100)}%`;
}

export function LearningTrackingPanel({ directory, chapters, knowledgePoints, questions, answers, homework, range, loading, incomplete, onNavigate }: Props) {
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const markerId = useId();
  const tickId = useId();
  const related = useMemo(() => buildTrackingNetwork(directory, chapters, knowledgePoints, questions), [directory, chapters, knowledgePoints, questions]);
  const nodes = useMemo(() => [directory, ...related], [directory, related]);
  const events = useMemo(() => buildTrackingEvents(nodes, chapters, knowledgePoints, answers, homework, range), [nodes, chapters, knowledgePoints, answers, homework, range]);
  const dates = useMemo(() => {
    const values = new Set<string>();
    for (const list of events.values()) for (const event of list) values.add(event.date);
    values.add(trackingDay(range?.end ?? new Date().toISOString()));
    return [...values].filter(Boolean).sort();
  }, [events, range?.end]);
  const index = selectedDay === null ? dates.length - 1 : Math.max(0, dates.filter((date) => date <= selectedDay).length - 1);
  const day = dates[index];
  const stats = useMemo(() => new Map(nodes.map((node) => [trackingKey(node), trackingStats(events.get(trackingKey(node)) ?? [], day)])), [nodes, events, day]);
  const heatmapDates = dates.slice(Math.max(0, index - 5), index + 1);
  const series = useMemo(() => trackingSeries(events.get(trackingKey(directory)) ?? [], dates), [events, directory, dates]);
  const currentPage = Math.min(page, Math.max(0, Math.ceil(related.length / 8) - 1));
  const visible = related.slice(currentPage * 8, currentPage * 8 + 8);
  const positions = visible.map((node, i) => {
    const angle = -Math.PI / 2 + i * 2 * Math.PI / visible.length;
    return { node, x: 50 + Math.cos(angle) * 36, y: 50 + Math.sin(angle) * 35 };
  });
  const chartX = (i: number) => 42 + i * 640 / Math.max(1, dates.length - 1);
  const chartY = (rate: number) => 126 - rate * 104;
  const line = series.map((stat, i) => stat.rate === null ? "" : `${i === 0 || series[i - 1].rate === null ? "M" : "L"} ${chartX(i)} ${chartY(stat.rate)}`).join(" ");
  const go = (node: StudentQuestionDirectory) => { setPage(0); onNavigate(node); };
  return (
    <section className="space-y-4 rounded-lg border border-ink-200 p-3" aria-label="学情追踪详情">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-medium text-ink-800">知识网络</h4>
        <span className="text-xs text-ink-500">实线箭头：前置节点 · 虚线：题目共现 · 点击节点切换中心</span>
      </div>
      {loading && <p className="text-xs text-ink-500" role="status">正在加载题库或知识点作业记录…</p>}
      {incomplete && <p className="text-xs text-amber-700" role="alert">部分作业记录未能加载，掌握度暂不完整。</p>}
      <div className="space-y-1">
        <div className="flex justify-between text-xs text-ink-600"><span>历史时间轴</span><strong>{day}</strong></div>
        <input aria-label="历史时间轴" type="range" list={tickId} min={0} max={dates.length - 1} value={index} disabled={dates.length <= 1} onChange={(e) => setSelectedDay(dates[Number(e.target.value)])} className="w-full accent-gold-600" />
        <datalist id={tickId}>{dates.map((date, i) => <option key={date} value={i} />)}</datalist>
        <div className="flex justify-between gap-1 text-[10px] text-ink-500">
          {dates.filter((_, i) => i === 0 || i === dates.length - 1 || (dates.length > 2 && i % Math.ceil(dates.length / 6) === 0)).map((date) => (
            <button key={date} type="button" onClick={() => setSelectedDay(date)} className="hover:text-gold-700">{date}</button>
          ))}
        </div>
      </div>
      <div className="grid gap-3 lg:grid-cols-[1.15fr_1fr]">
      <div>
      <div className="overflow-x-auto">
        <div className="relative h-[340px] min-w-[440px] rounded-lg bg-mist/40">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden="true">
            <defs><marker id={markerId} markerWidth="5" markerHeight="5" refX="4" refY="2.5" orient="auto"><path d="M0 0 L5 2.5 L0 5" fill="#64748b" /></marker></defs>
            {positions.map(({ node, x, y }) => <g key={trackingKey(node)}>
              {node.shared > 0 && <line x1={x} y1={y} x2="50" y2="50" stroke="#94a3b8" strokeWidth=".45" strokeDasharray="1.5 1" />}
              {node.prerequisite && <line x1={x} y1={y} x2={50 + (x - 50) * .34} y2={50 + (y - 50) * .34} stroke="#64748b" strokeWidth=".5" markerEnd={`url(#${markerId})`} />}
            </g>)}
          </svg>
          {[{ node: directory, x: 50, y: 50 }, ...positions].map(({ node, x, y }, i) => {
            const stat = stats.get(trackingKey(node)) ?? EMPTY;
            return <button key={trackingKey(node)} type="button" aria-label={`${i === 0 ? "中心节点" : "查看知识网络"} ${node.name}`} aria-current={i === 0 ? "true" : undefined} onClick={() => i !== 0 && go(node)} title={i === 0 ? node.name : `${node.name}（共现 ${related.find((item) => trackingKey(item) === trackingKey(node))?.shared ?? 0} 题）`} style={{ left: `${x}%`, top: `${y}%`, backgroundColor: color(stat) }} className={`absolute flex w-[104px] -translate-x-1/2 -translate-y-1/2 flex-col items-center rounded-lg border px-2 py-2 text-xs text-slate-900 shadow-sm ${i === 0 ? "border-slate-700 font-semibold" : "border-slate-300 hover:border-slate-700"}`}>
              <span className="w-full truncate">{node.name}</span><span>{label(stat)}</span>
            </button>;
          })}
        </div>
      </div>
      {related.length === 0 && <p className="text-xs text-ink-500">暂无前置节点或题目共现节点。</p>}
      {related.length > 8 && <div className="flex justify-center gap-4 text-xs"><button type="button" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>上一组</button><span>{currentPage + 1} / {Math.ceil(related.length / 8)}</span><button type="button" disabled={(currentPage + 1) * 8 >= related.length} onClick={() => setPage(currentPage + 1)}>下一组</button></div>}
      </div>
      <div className="min-w-0 rounded-lg border border-ink-100 p-2">
        <h4 className="mb-2 font-medium text-ink-800">掌握度热力图</h4>
        <p className="mb-2 text-xs text-ink-500">行：目录节点 · 列：截至所选日期的最近六个记录日</p>
        <div className="max-h-[340px] overflow-auto">
          <table className="w-full border-separate border-spacing-1 text-xs">
            <thead><tr><th scope="col" className="text-left text-ink-500">节点</th>{heatmapDates.map((date) => <th key={date} scope="col" title={date} className={date === day ? "text-gold-700" : "text-ink-500"}>{date.slice(5)}</th>)}</tr></thead>
            <tbody>{nodes.map((node) => {
              const values = trackingSeries(events.get(trackingKey(node)) ?? [], heatmapDates);
              return <tr key={trackingKey(node)}>
                <th scope="row" className="max-w-[120px] text-left font-normal"><button type="button" onClick={() => go(node)} title={node.name} className="block w-full truncate text-left hover:text-gold-700">{node.name}</button></th>
                {values.map((stat, i) => <td key={heatmapDates[i]} title={`${node.name} · ${heatmapDates[i]}：${label(stat)}，全对 ${stat.correct}/${stat.total}，待评 ${stat.pending}`} style={{ backgroundColor: color(stat) }} className="rounded px-1 py-2 text-center text-[10px] text-slate-900">{stat.rate === null ? stat.pending ? "待评" : "—" : label(stat)}</td>)}
              </tr>;
            })}</tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-ink-500">绿：已掌握（≥80%） · 黄：基本掌握（≥60%） · 红：薄弱 · 灰：未训练 · 青：已做待评</p>
      </div>
      </div>
      <div>
        <h4 className="font-medium text-ink-800">掌握度时间线</h4>
        <p className="text-xs text-ink-500">所选时间范围内累计正确率，未评记录不计入正确率。</p>
        <svg viewBox="0 0 710 155" className="w-full" role="img" aria-label="掌握度随时间变化折线图">
          {[0, .5, 1].map((rate) => <g key={rate}><text x="3" y={chartY(rate) + 4} fontSize="10" fill="currentColor">{rate * 100}%</text><line x1="42" x2="682" y1={chartY(rate)} y2={chartY(rate)} stroke="#cbd5e1" strokeDasharray="3 3" /></g>)}
          <line x1={chartX(index)} x2={chartX(index)} y1="16" y2="126" stroke="#a16207" strokeDasharray="4 3" />
          <path d={line} fill="none" stroke="#0d9488" strokeWidth="2" />
          {series.map((stat, i) => stat.rate === null ? null : <circle key={dates[i]} cx={chartX(i)} cy={chartY(stat.rate)} r="2" fill="#0d9488"><title>{dates[i]}：{label(stat)}</title></circle>)}
          {series[index]?.rate != null && <circle cx={chartX(index)} cy={chartY(series[index].rate)} r="4" fill="#0d9488" />}
          <text x="42" y="145" fontSize="10" fill="currentColor">{dates[0]}</text>
          {dates.length > 1 && <text x="682" y="145" fontSize="10" textAnchor="end" fill="currentColor">{dates.at(-1)}</text>}
        </svg>
        <p className="text-xs text-ink-600">{day}：{label(series[index] ?? EMPTY)}（全对 {series[index]?.correct ?? 0} / 已评 {series[index]?.total ?? 0}，待评 {series[index]?.pending ?? 0}）</p>
      </div>
    </section>
  );
}
