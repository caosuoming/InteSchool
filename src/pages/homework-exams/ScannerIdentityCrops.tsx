import type { AnswerSheetScanRegion } from "@/types/scanner";

function ScannerIdentityCrop({ fileId, title, region }: { fileId: string; title: string; region: AnswerSheetScanRegion }) {
  return <figure className="min-w-0 space-y-1">
    <figcaption className="text-xs font-medium text-ink-800">{title}</figcaption>
    <div className="relative w-36 overflow-hidden rounded border border-ink-200 bg-mist sm:w-44" style={{ aspectRatio: `${region.width} / ${region.height}` }}>
      <img src={`/api/files/${encodeURIComponent(fileId)}`} alt={title} draggable={false}
        className="pointer-events-none absolute max-w-none select-none"
        style={{
          left: `${-region.x * 100 / region.width}%`, top: `${-region.y * 100 / region.height}%`,
          width: `${100 / region.width}%`, height: `${100 / region.height}%`,
        }} />
    </div>
  </figure>;
}

/** 用真实原图裁剪，不是标注框或另一张占位示意图。 */
export function ScannerIdentityCrops({ fileId, nameRegion, numberRegion }: {
  fileId: string;
  nameRegion?: AnswerSheetScanRegion;
  numberRegion?: AnswerSheetScanRegion;
}) {
  if (!nameRegion && !numberRegion) return <div className="w-full rounded border border-dashed border-ink-200 p-3 text-xs text-ink-500 sm:w-44">
    <p className="font-medium text-ink-700">姓名区 / 学号或研题号区</p>
    <p className="mt-1">该历史快照未保存截图坐标，请打开左侧原卷核对。</p>
  </div>;
  return <div className="flex w-full flex-wrap gap-3 sm:w-auto" aria-label="身份信息区域截图">
    {nameRegion && <ScannerIdentityCrop fileId={fileId} title="“姓名”区截图" region={nameRegion} />}
    {numberRegion && <ScannerIdentityCrop fileId={fileId} title="“学号或研题号”区截图" region={numberRegion} />}
  </div>;
}
