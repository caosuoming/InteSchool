import { describe, expect, it } from "vitest";
import { matchYantiNumber, yantiNumberLayout } from "./yanti-number";

describe("研题号答题卡", () => {
  it("prints the school prefix for six-digit filling and YT for joint exams", () => {
    expect(yantiNumberLayout("yantiSchool", "01", 8)).toEqual({ label: "研题号", prefix: "YT01", digits: 6, mode: "yantiSchool" });
    expect(yantiNumberLayout("yantiJoint", undefined, 8)).toEqual({ label: "研题号", prefix: "YT", digits: 8, mode: "yantiJoint" });
    expect(yantiNumberLayout("yantiJoint", undefined, 9).digits).toBe(9);
    expect(yantiNumberLayout(undefined, undefined, 7).digits).toBe(7);
  });
  it("matches only an exact, unique number in the visible roster", () => {
    const student = { id: "a", yantiNumber: "YT01260001" };
    expect(matchYantiNumber([student], "260001", "01")).toBe(student);
    expect(matchYantiNumber([student], "01260001")).toBe(student);
    expect(matchYantiNumber([student], "yt01260001")).toBe(student);
    expect(matchYantiNumber([student], "260001", "02")).toBeUndefined();
    expect(matchYantiNumber([student, { ...student, id: "b" }], "YT01260001")).toBeUndefined();
  });
});
