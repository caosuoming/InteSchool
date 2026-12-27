import { rpcCall } from "./api";
import type { DashboardPendingTodos, DashboardSummary } from "@/types";

export const dashboardService = {
  async getSummary(weekStartIso: string): Promise<DashboardSummary> {
    return rpcCall("dashboard", "getSummary", [null, weekStartIso]);
  },

  async getPendingTodos(schoolId: string): Promise<DashboardPendingTodos> {
    return rpcCall("dashboard", "getPendingTodos", [null, schoolId]);
  },
};
