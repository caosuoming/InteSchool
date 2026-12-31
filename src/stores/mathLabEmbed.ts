import { create } from "zustand";
import type { Tool2D } from "@/lib/geometry2d-tools";
import type { Tool3D } from "@/lib/geometry3d-tools";
import type { MathModelId } from "@/lib/math-lab-models";
import type { CoordinateAxis, MathLabDimension, MathLabQuickAction } from "@/lib/math-lab-classroom";

export interface MathLabEmbedActions {
  selectTool2d: (tool: Tool2D) => void;
  snap2d: () => void;
  selectTool3d: (tool: Tool3D) => void;
  switchTab: (tab: "2d" | "3d") => void;
  zoomIn: () => void;
  zoomOut: () => void;
  resetView: () => void;
  toggleGrid: () => void;
  toggleAxes: () => void;
  resetExperiment: () => void;
  finishPending: () => void;
  insertModel: (id: MathModelId) => void;
  addExpression: (expression: string) => boolean;
  selectAxis: (axis: CoordinateAxis, dimension?: MathLabDimension) => void;
  undo: () => void;
  redo: () => void;
  clear: () => void;
  toggleSelectedVisible: () => void;
  deleteSelected: () => void;
}

export interface MathLabEmbedState {
  id: string;
  title?: string;
  tab: "2d" | "3d";
  tool2d: Tool2D;
  tool3d: Tool3D;
  activeAxis: CoordinateAxis | null;
  pendingCount: number;
  canFinish: boolean;
  finishLabel: string;
  showGrid: boolean;
  showAxes: boolean;
  objectCount: number;
  selectedObjectLabel: string;
  selectedObjectVisible: boolean;
  selectedCount: number;
  canUndo: boolean;
  canRedo: boolean;
  hint: string;
}

export interface MathLabEmbedSession extends MathLabEmbedState {
  mountOrder: number;
  actions: MathLabEmbedActions;
}

interface MathLabEmbedStore {
  sessions: MathLabEmbedSession[];
  activeSessionId: string | null;
  /** 兼容已有读取入口，始终等于当前选中的会话。 */
  session: MathLabEmbedSession | null;
  dockExpanded: boolean;
  modelsExpanded: boolean;
  register: (session: MathLabEmbedSession) => void;
  unregister: (id: string) => void;
  selectSession: (id: string) => void;
  setDockExpanded: (expanded: boolean) => void;
  setModelsExpanded: (expanded: boolean) => void;
}

let mountCounter = 0;
export function nextMathLabEmbedMountOrder(): number {
  mountCounter += 1;
  return mountCounter;
}

function withActive(
  sessions: MathLabEmbedSession[],
  activeSessionId: string | null,
): Pick<MathLabEmbedStore, "sessions" | "activeSessionId" | "session"> {
  const session = sessions.find((item) => item.id === activeSessionId) ?? sessions.at(-1) ?? null;
  return { sessions, activeSessionId: session?.id ?? null, session };
}

export const useMathLabEmbedStore = create<MathLabEmbedStore>((set) => ({
  sessions: [],
  activeSessionId: null,
  session: null,
  dockExpanded: false,
  modelsExpanded: false,
  register: (session) => set((current) => {
    const exists = current.sessions.some((item) => item.id === session.id);
    const sessions = exists
      ? current.sessions.map((item) => item.id === session.id ? session : item)
      : [...current.sessions, session];
    const active = current.activeSessionId && sessions.some((item) => item.id === current.activeSessionId)
      ? current.activeSessionId
      : sessions.at(-1)?.id ?? null;
    return withActive(sessions, active);
  }),
  unregister: (id) => set((current) => withActive(
    current.sessions.filter((item) => item.id !== id),
    current.activeSessionId === id ? null : current.activeSessionId,
  )),
  selectSession: (id) => set((current) => current.sessions.some((item) => item.id === id)
    ? withActive(current.sessions, id) : current),
  setDockExpanded: (dockExpanded) => set({ dockExpanded }),
  setModelsExpanded: (modelsExpanded) => set({ modelsExpanded }),
}));

export function useMathLabEmbedSession(): MathLabEmbedSession | null {
  return useMathLabEmbedStore((state) => state.session);
}

export type { MathLabQuickAction };
