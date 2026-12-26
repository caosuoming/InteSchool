import { create } from "zustand";
import type { Teacher, TeacherAffiliation } from "@/types";
import { authService } from "@/services/auth";
import { clearResourceCache } from "@/lib/resource-cache";

interface AuthState {
  teacher: Teacher | null;
  loading: boolean;
  error: string | null;
  init: () => Promise<void>;
  login: (identifier: string, password: string) => Promise<boolean>;
  /** 扫描端“本校任一老师登录认证”：成功返回已切换到该校的教师，失败抛错以便页面展示原因。 */
  scannerLogin: (schoolId: string, identifier: string, password: string) => Promise<Teacher>;
  register: (input: Parameters<typeof authService.register>[0]) => Promise<"active" | "pending" | false>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  updateProfile: (patch: Parameters<typeof authService.updateProfile>[0]) => Promise<boolean>;
  clearError: () => void;
  switchAffiliation: (affiliationId: string) => Promise<boolean>;
  switchSubject: (subject: string) => Promise<boolean>;
  switchPlatformSchool: (schoolId: string) => Promise<boolean>;
  getCurrentAffiliation: () => TeacherAffiliation | null;
  getAffiliations: () => TeacherAffiliation[];
}

export const useAuthStore = create<AuthState>((set, get) => ({
  teacher: null,
  loading: true,
  error: null,

  init: async () => {
    set({ loading: true, error: null });
    try {
      const teacher = await authService.init();
      if (!teacher) clearResourceCache();
      set({ teacher, loading: false });
    } catch (error) {
      set({
        teacher: null,
        loading: false,
        error: error instanceof Error ? error.message : "服务暂时不可用",
      });
    }
  },

  login: async (identifier, password) => {
    set({ loading: true, error: null });
    try {
      const teacher = await authService.login(identifier, password);
      clearResourceCache();
      set({ teacher, loading: false });
      return true;
    } catch (error) {
      set({ error: error instanceof Error ? error.message : "登录失败", loading: false });
      return false;
    }
  },

  scannerLogin: async (schoolId, identifier, password) => {
    const teacher = await authService.scannerLogin(schoolId, identifier, password);
    clearResourceCache();
    set({ teacher, error: null, loading: false });
    return teacher;
  },

  register: async (input) => {
    set({ loading: true, error: null });
    try {
      const teacher = await authService.register(input);
      set({ teacher, loading: false });
      return teacher ? "active" : "pending";
    } catch (error) {
      set({ error: error instanceof Error ? error.message : "注册失败", loading: false });
      return false;
    }
  },

  logout: async () => {
    await authService.logout();
    clearResourceCache();
    set({ teacher: null });
  },

  refresh: async () => {
    const teacher = await authService.refreshCurrentTeacher();
    if (!teacher) clearResourceCache();
    set({ teacher });
  },

  updateProfile: async (patch) => {
    try {
      const teacher = await authService.updateProfile(patch);
      set({ teacher, error: null });
      return true;
    } catch (error) {
      set({ error: error instanceof Error ? error.message : "资料保存失败" });
      return false;
    }
  },

  clearError: () => set({ error: null }),

  switchAffiliation: async (affiliationId) => {
    const { teacher } = get();
    if (!teacher) return false;
    try {
      await authService.switchAffiliation(teacher.id, affiliationId);
      const updated = authService.getCurrentTeacher();
      set({ teacher: updated });
      return true;
    } catch (error) {
      set({ error: error instanceof Error ? error.message : "切换身份失败" });
      return false;
    }
  },

  switchPlatformSchool: async (schoolId) => {
    if (!get().teacher) return false;
    try {
      const teacher = await authService.switchPlatformSchool(schoolId);
      set({ teacher, error: null });
      return true;
    } catch (error) {
      set({ error: error instanceof Error ? error.message : "切换学校失败" });
      return false;
    }
  },

  switchSubject: async (subject) => {
    const current = get().getCurrentAffiliation();
    if (!current || !current.schoolId) return false;
    try {
      const teacher = await authService.switchSubject(current.id, subject);
      clearResourceCache();
      set({ teacher, error: null });
      return true;
    } catch (error) {
      set({ error: error instanceof Error ? error.message : "切换学科失败" });
      return false;
    }
  },

  getCurrentAffiliation: () => {
    const { teacher } = get();
    return teacher ? authService.getCurrentAffiliation(teacher.id) : null;
  },

  getAffiliations: () => {
    const { teacher } = get();
    return teacher ? authService.getAffiliations(teacher.id) : [];
  },
}));
