import { Maximize2, Minimize2 } from "lucide-react";
import type { FullscreenController } from "@/hooks/useFullscreen";

/** 三类作业预览统一的全屏按钮与浏览器/页面内降级行为。 */
export function HomeworkFullscreenButton({ fullscreen }: { fullscreen: FullscreenController }) {
  return (
    <button type="button" aria-label={fullscreen.label} aria-pressed={fullscreen.isFullscreen}
      title={fullscreen.label} onClick={fullscreen.toggle}
      className="flex h-9 items-center gap-1 rounded-lg bg-neutral-800 px-2 text-xs hover:bg-neutral-700">
      {fullscreen.isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
      <span>{fullscreen.label}</span>
    </button>
  );
}
