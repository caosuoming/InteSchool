import { useFullscreen, type FullscreenController } from "./useFullscreen";

/** 传给 2D / 3D 面板的绑定数据，用于全屏状态与画布高度联动。 */
export interface MathLabFullscreenBinding {
  active: boolean;
  label: string;
  onToggle: () => void;
}

/** 数学实验全屏控制；实现与通用全屏控制共用，保留原有接口避免调用方改动。 */
export type MathLabFullscreenController = FullscreenController;

/**
 * 数学实验全屏控制（页面顶部操作栏按钮与全屏标题栏共用）：
 * 优先请求浏览器全屏，API 不可用或被拒绝时退化为页面内最大化；
 * 监听 fullscreenchange 保持按钮文案与真实状态一致。
 */
export function useMathLabFullscreen(): MathLabFullscreenController {
  return useFullscreen();
}
