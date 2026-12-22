import { useCallback, useEffect, useState } from "react";

/** 传给 2D / 3D 面板的绑定数据，用于全屏状态与画布高度联动。 */
export interface MathLabFullscreenBinding {
  active: boolean;
  label: string;
  onToggle: () => void;
}

export interface MathLabFullscreenController {
  /** 浏览器全屏或页面内最大化任一开启都为 true。 */
  isFullscreen: boolean;
  /** 当前是否处于浏览器原生全屏。 */
  isBrowserFullscreen: boolean;
  /** 是否处于页面内最大化（全屏 API 不可用时的降级形态）。 */
  isMaximized: boolean;
  toggle: () => void;
  exit: () => void;
  label: string;
}

function browserFullscreenElement(): Element | null {
  if (typeof document === "undefined") return null;
  return document.fullscreenElement || null;
}

/**
 * 数学实验全屏控制（页面顶部操作栏按钮与全屏标题栏共用）：
 * 优先请求浏览器全屏，API 不可用或被拒绝时退化为页面内最大化；
 * 监听 fullscreenchange 保持按钮文案与真实状态一致（用户按 Esc 退出浏览器全屏时一并退出最大化）。
 */
export function useMathLabFullscreen(): MathLabFullscreenController {
  const [isBrowserFullscreen, setIsBrowserFullscreen] = useState<boolean>(
    () => Boolean(browserFullscreenElement()),
  );
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const sync = () => {
      const active = Boolean(browserFullscreenElement());
      setIsBrowserFullscreen(active);
      // 浏览器全屏被用户退出（Esc）时，页面内最大化一并退出。
      if (!active) setIsMaximized(false);
    };
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  const exit = useCallback(() => {
    setIsMaximized(false);
    if (typeof document === "undefined") return;
    if (!browserFullscreenElement()) return;
    try {
      const request = document.exitFullscreen;
      if (typeof request === "function") {
        const result = request.call(document) as Promise<void> | undefined;
        if (result && typeof result.catch === "function") void result.catch(() => undefined);
      }
    } catch {
      // 忽略退出全屏失败，页面内状态仍然还原。
    }
  }, []);

  const toggle = useCallback(() => {
    if (isMaximized || browserFullscreenElement()) {
      exit();
      return;
    }
    // 先进入页面内最大化，再尝试请求浏览器全屏；请求失败时保持页面内最大化。
    setIsMaximized(true);
    if (typeof document === "undefined") return;
    const target = document.documentElement;
    const request = target?.requestFullscreen;
    if (typeof request !== "function") return;
    try {
      const result = request.call(target) as Promise<void> | undefined;
      if (result && typeof result.catch === "function") void result.catch(() => undefined);
    } catch {
      // 浏览器拒绝全屏时退化为页面内最大化。
    }
  }, [exit, isMaximized]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (!isMaximized) return;
      if (browserFullscreenElement()) return;
      setIsMaximized(false);
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isMaximized]);

  const isFullscreen = isBrowserFullscreen || isMaximized;

  return {
    isFullscreen,
    isBrowserFullscreen,
    isMaximized,
    toggle,
    exit,
    label: isFullscreen ? "退出全屏" : "全屏",
  };
}
