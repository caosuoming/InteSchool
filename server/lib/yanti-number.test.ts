import { describe, expect, it } from "vitest";
import type { AppState } from "../types.js";
import { assignYantiNumbers } from "./yanti-number.js";

describe("研题号 allocation", () => {
  it("keeps numbers through transfers, deletion and restoration without reusing them", () => {
    const state = {
      teachers: [], currentTeacherId: null,
      schools: [{ id: "a" }, { id: "b" }],
      schoolClasses: [{ id: "a1", schoolId: "a", gradeYear: 2026 }, { id: "b1", schoolId: "b", gradeYear: 2025 }],
      students: [{ id: "s1", schoolId: "a", classId: "a1" }, { id: "external", schoolId: "", classId: "" }],
    } as AppState;
    const roster = () => state.students as Array<Record<string, unknown>>;
    expect(assignYantiNumbers(state)).toBe(true);
    expect(roster()[0].yantiNumber).toBe("YT01260001");
    expect(roster()[1].yantiNumber).toBeUndefined();
    expect(assignYantiNumbers(state)).toBe(false);
    Object.assign(roster()[0], { schoolId: "b", classId: "b1", status: "transferred", studentNo: "changed" });
    assignYantiNumbers(state);
    expect(roster()[0].yantiNumber).toBe("YT01260001");
    state.students = [roster()[1], { id: "s2", schoolId: "a", classId: "a1" }];
    assignYantiNumbers(state);
    expect(roster()[1].yantiNumber).toBe("YT01260002");
    Object.assign(roster()[0], { schoolId: "b", classId: "b1" });
    assignYantiNumbers(state);
    expect(roster()[0].yantiNumber).toBe("YT02250001");
  });

  it("expands school prefixes past two digits and avoids inventing missing enrollment years", () => {
    const state = {
      teachers: [], currentTeacherId: null,
      schools: Array.from({ length: 100 }, (_, i) => ({ id: String(i) })),
      schoolClasses: [{ id: "c", schoolId: "99" }],
      students: [{ id: "s", schoolId: "99", classId: "c" }],
    } as AppState;
    assignYantiNumbers(state);
    expect((state.schools as Array<Record<string, unknown>>)[99].yantiSchoolCode).toBe("100");
    expect((state.students as Array<Record<string, unknown>>)[0].yantiNumber).toBeUndefined();
  });
  it("links a personal entry to a uniquely matching school roster without replacing its ID", () => {
    const state = {
      teachers: [], currentTeacherId: null,
      schools: [{ id: "a", name: "甲校" }],
      schoolClasses: [{ id: "a1", schoolId: "a", gradeYear: 2026 }],
      students: [
        { id: "personal", name: "张三", studentNo: "001", externalSchool: "甲校", schoolId: "", classId: "", grade: "高一" },
        { id: "unmatched", name: "张三", studentNo: "002", externalSchool: "甲校", schoolId: "", classId: "" },
      ],
    } as AppState;
    assignYantiNumbers(state);
    const roster = () => state.students as Array<Record<string, unknown>>;
    expect(roster()[0].yantiNumber).toBeUndefined();
    roster().push({ id: "official", name: "张三", studentNo: "001", schoolId: "a", classId: "a1", grade: "高一", status: "active" });
    assignYantiNumbers(state);
    expect(roster()[0]).toMatchObject({ id: "personal", yantiNumber: "YT01260001" });
    expect(roster()[1].yantiNumber).toBeUndefined();
    expect(roster()[2].yantiNumber).toBe(roster()[0].yantiNumber);
    Object.assign(roster()[0], { schoolId: "a", classId: "a1" });
    assignYantiNumbers(state);
    expect(roster()[0].yantiNumber).toBe("YT01260001");
  });

  it("rejects a client-supplied number on an unregistered record", () => {
    const state = {
      teachers: [], currentTeacherId: null,
      students: [{ id: "personal", classId: "", schoolId: "", yantiNumber: "YT01260001" }],
    } as AppState;
    expect(assignYantiNumbers(state)).toBe(true);
    expect((state.students as Array<{ yantiNumber?: string }>)[0].yantiNumber).toBeUndefined();
  });

});
