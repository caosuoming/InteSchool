import { create } from "zustand";
import type { Tool2D } from "@/lib/geometry2d-tools";
import type { Tool3D } from "@/lib/geometry3d-tools";
import type { MathModelId } from "@/lib/math-lab-models";

/**
 * 课件 / 上课页中嵌入的数学实验向页面级工具栏暴露的操作。
 * 工具栏折叠在上课页面左侧，画布缩放不会影响工具按钮尺寸。
 */
export interface MathLabEmbedActions {
  selectTool2d: (tool: Tool2D) => void;
  selectTool3d: (tool: Tool3D) => void;
  switchTab: (tab: "2d" | "3d") => void;
  zoomIn: () => void;
  zoomOut: () => void;
  resetView: () => void;
  toggleGrid: () => void;
  resetExperiment: () => void;
  finishPending: () => void;
  insertModel: (id: MathModelId) => void;
}

export interface MathLabEmbedState {
  id: string;
  tab: "2d" | "3d";
  tool2d: Tool2D;
  tool3d: Tool3D;
  pendingCount: number;
  canFinish: boolean;
  finishLabel: string;
  showGrid: boolean;
  objectCount: number;
  hint: string;
}

export interface MathLabEmbedSession extends MathLabEmbedState {
  /** 挂载顺序：同一页面存在多个嵌入实验时，较新的会话优先接管页面工具栏。 */
  mountOrder: number;
  actions: MathLabEmbedActions;
}

interface MathLabEmbedStore {
  session: MathLabEmbedSession | null;
  dockExpanded: boolean;
  modelsExpanded: boolean;
  register: (session: MathLabEmbedSession) => void;
  unregister: (id: string) => void;
  setDockExpanded: (expanded: boolean) => void;
  setModelsExpanded: (expanded: boolean) => void;
}

let mountCounter = 0;

/** 生成递增的挂载序号，用于决定哪个嵌入实验接管页面工具栏。 */
export function nextMathLabEmbedMountOrder(): number {
  mountCounter += 1;
  return mountCounter;
}

export const useMathLabEmbedStore = create<MathLabEmbedStore>((set) => ({
  session: null,
  dockExpanded: false,
  modelsExpanded: false,
  register: (session) => set((current) => (
    current.session && current.session.mountOrder > session.mountOrder
      ? current
      : { session }
  )),
  unregister: (id) => set((current) => (current.session?.id === id ? { session: null } : current)),
  setDockExpanded: (dockExpanded) => set({ dockExpanded }),
  setModelsExpanded: (modelsExpanded) => set({ modelsExpanded }),
}));

export function useMathLabEmbedSession(): MathLabEmbedSession | null {
  return useMathLabEmbedStore((state) => state.session);
}
