import { describe, expect, it } from "vitest";
import { runWithState } from "../runtime-db.js";
import { dashboardTodoService } from "./dashboardTodo.js";
import type { AppState } from "../types.js";

const sample = {
  type: "document" as const, resourceId: "doc1", title: "批量导入.docx",
  detail: "等待入库", href: "/import", status: "completed" as const,
};

function state(): AppState {
  return {
    teachers: [], currentTeacherId: null, dashboardTodos: [],
    documents: [{ id: "doc1", teacherId: "teacher1" }],
  };
}

describe("dashboardTodoService", () => {
  it("persists completed and cancelled snapshots independently per teacher", async () => {
    const data = state();
    await runWithState(data, async () => {
      const completed = await dashboardTodoService.setTodoStatus("teacher1", sample);
      expect(completed.id).toBe("teacher1:document:doc1");
      expect((await dashboardTodoService.listTodoRecords("teacher1"))[0]?.status).toBe("completed");
      await dashboardTodoService.setTodoStatus("teacher1", { ...sample, status: "cancelled" });
      const items = await dashboardTodoService.listTodoRecords("teacher1");
      expect(items).toHaveLength(1);
      expect(items[0].status).toBe("cancelled");
      expect(await dashboardTodoService.listTodoRecords("teacher2")).toEqual([]);
    });
  });

  it("creates personal pending todos and preserves their details when archived", async () => {
    await runWithState(state(), async () => {
      const input = { title: " 备课 ", detail: "准备材料", dueDate: "2026-12-15" };
      const todo = await dashboardTodoService.createManualTodo("teacher1", input);
      expect(todo).toMatchObject({ type: "manual", status: "pending", title: "备课", detail: "准备材料", dueDate: input.dueDate });
      const second = await dashboardTodoService.createManualTodo("teacher1", { title: "另一项", detail: "" });
      expect(second.id).not.toBe(todo.id);
      expect(await dashboardTodoService.listTodoRecords("teacher2")).toEqual([]);
      const change = { ...todo, title: "不能覆盖标题", status: "completed" as const };
      await expect(dashboardTodoService.setTodoStatus("teacher2", change)).rejects.toThrow("无权操作");
      await expect(dashboardTodoService.setTodoStatus("teacher1", { ...change, resourceId: "missing" })).rejects.toThrow("无权操作");
      const completed = await dashboardTodoService.setTodoStatus("teacher1", change);
      expect(completed).toMatchObject({ ...input, title: "备课", status: "completed" });
      expect((await dashboardTodoService.listTodoRecords("teacher1")).map((item) => item.status).sort()).toEqual(["completed", "pending"]);
      expect(await dashboardTodoService.setTodoStatus("teacher1", { ...second, status: "cancelled" })).toMatchObject({ status: "cancelled" });
    });
  });

  it("rejects invalid titles and calendar dates", async () => {
    await runWithState(state(), async () => {
      for (const input of [
        { title: " ", detail: "" },
        { title: "备课", detail: "", dueDate: "2026-02-30" },
        { title: "备课", detail: "", dueDate: "tomorrow" },
        { title: "备课", detail: "x".repeat(601) },
      ]) {
        await expect(dashboardTodoService.createManualTodo("teacher1", input)).rejects.toThrow("参数不合法");
      }
    });
  });

  it("rejects tasks that do not belong to the teacher and invalid URLs", async () => {
    await runWithState(state(), async () => {
      await expect(dashboardTodoService.setTodoStatus("teacher2", sample))
        .rejects.toThrow("待办事项不存在或无权操作");
      await expect(dashboardTodoService.setTodoStatus("teacher1", { ...sample, href: "//example.com" }))
        .rejects.toThrow("待办事项参数不合法");
      await expect(dashboardTodoService.setTodoStatus("teacher1", { ...sample, type: "unknown" as never }))
        .rejects.toThrow("待办事项参数不合法");
    });
  });
});
