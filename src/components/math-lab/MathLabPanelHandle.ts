/**
 * 数学实验 2D / 3D 面板向页面顶部操作栏暴露的命令式操作与历史状态。
 * 撤销 / 重做 / 清空属于页面级全局操作，由面板维护历史并通过该句柄统一触发。
 */
export interface MathLabPanelHistoryState {
  canUndo: boolean;
  canRedo: boolean;
  canClear: boolean;
}

export interface MathLabPanelHandle {
  undo: () => void;
  redo: () => void;
  clear: () => void;
}

export const EMPTY_MATH_LAB_PANEL_HISTORY: MathLabPanelHistoryState = {
  canUndo: false,
  canRedo: false,
  canClear: false,
};
