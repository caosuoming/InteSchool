import { useState } from "react";
import type { AnswerSheetScanStructure } from "@/types/scanner";

const regionLabels = { choice: "选择题填涂", fill: "填空题答题区", essay: "解答题答题区" } as const;
const regionLabel = (region: AnswerSheetScanStructure["regions"][number]) => regionLabels[region.type as "choice" | "fill" | "essay"];

/** 按快照显示身份格及逐题位置；可切换题目并核对选择题像素候选，不自动给主观题评分。 */
export function ScannerAnswerRegions({ fileId, structure }: { fileId: string; structure: AnswerSheetScanStructure }) {
  const [selected, setSelected] = useState("");
  const active = structure.regions.find((region) => region.id === selected);
  return <section className="w-full space-y-2 rounded border border-ink-200 p-3" aria-label="答题区域识别">
    <p className="text-xs text-ink-600">以下位置来自本扫描件二维码绑定的历史版面；填空题、解答题只定位答题框，需人工阅卷。</p>
    <label className="text-sm">选择题目区域 <select className="rounded border border-ink-200 px-2 py-1" value={selected} onChange={(event) => setSelected(event.target.value)}>
      <option value="">查看全部区域</option>
      {structure.regions.map((region, index) => <option key={`${region.id}-${index}`} value={region.id}>{regionLabel(region)} · {region.questionId || region.id}</option>)}
    </select></label>
    {Array.from(new Set(structure.regions.filter((region) => !selected || region.id === selected).map((region) => region.page))).sort().map((page) => <div key={page}>
      <p className="text-xs font-medium">第 {page + 1} 页（按打印顺序定位）</p>
      <div className="relative w-full max-w-3xl">
        <img src={`/api/files/${encodeURIComponent(fileId)}`} alt={`第 ${page + 1} 页题目答题区域扫描原图`} className="block aspect-[210/297] w-full bg-mist object-contain" />
        {structure.regions.filter((region) => region.page === page && (!selected || region.id === selected)).map((region, index) => <div
          key={`${region.id}-${index}`} className={`pointer-events-none absolute border-2 ${region.type === "choice" ? "border-sky-600" : "border-amber-600"}`}
          data-testid={`recognized-${region.type}-region`} aria-label={`${regionLabel(region)} ${region.questionId || region.id}`}
          style={{ left: region.x * 100 + "%", top: region.y * 100 + "%", width: region.width * 100 + "%", height: region.height * 100 + "%" }}
        />)}
      </div>
    </div>)}
    {active && <p role="status" className="text-xs text-ink-600">第 {active.page + 1} 页 · {regionLabel(active)}{active.type === "choice" ? ` · ${active.optionCount} 个选项 · ${active.direction === "vertical" ? "纵向" : "横向"}排列` : ""}</p>}
  </section>;
}
