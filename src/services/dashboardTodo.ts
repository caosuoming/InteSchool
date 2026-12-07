import { rpcCall } from "./api";
import type { DashboardTodoInput, DashboardTodoRecord, ManualDashboardTodoInput } from "@/types";

export const dashboardTodoService = {
  async listTodoRecords(teacherId: string): Promise<DashboardTodoRecord[]> {
    return rpcCall("dashboardTodo", "listTodoRecords", [teacherId]);
  },

  async createManualTodo(teacherId: string, input: ManualDashboardTodoInput): Promise<DashboardTodoRecord> {
    return rpcCall("dashboardTodo", "createManualTodo", [teacherId, input]);
  },

  async setTodoStatus(teacherId: string, input: DashboardTodoInput): Promise<DashboardTodoRecord> {
    return rpcCall("dashboardTodo", "setTodoStatus", [teacherId, input]);
  },
};
