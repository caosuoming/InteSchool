import { describe, expect, it } from "vitest";
import {
  compileExpression,
  evaluateConstant,
  formatNumber,
} from "@/lib/expression";

describe("expression evaluator", () => {
  it("evaluates arithmetic with precedence and parentheses", () => {
    expect(evaluateConstant("1 + 2 * 3")).toBe(7);
    expect(evaluateConstant("(1 + 2) * 3")).toBe(9);
    expect(evaluateConstant("2^3^2")).toBe(512);
    expect(evaluateConstant("-3 + 5")).toBe(2);
    expect(evaluateConstant("10 / 4")).toBe(2.5);
  });

  it("supports implicit multiplication, constants and functions", () => {
    expect(evaluateConstant("2pi")).toBeCloseTo(Math.PI * 2);
    expect(evaluateConstant("sqrt(16) + abs(-2)")).toBe(6);
    expect(evaluateConstant("sin(0) + cos(0)")).toBeCloseTo(1);
    expect(evaluateConstant("ln(e) + log(100)")).toBeCloseTo(3);
    expect(evaluateConstant("3(2 + 1)")).toBe(9);
    expect(compileExpression("2x")({ x: 4 })).toBe(8);
  });

  it("evaluates variables from scope", () => {
    const fn = compileExpression("x^2 + 2x + 1");
    expect(fn({ x: 3 })).toBe(16);
    expect(fn({ x: -1 })).toBe(0);
  });

  it("rejects invalid expressions", () => {
    expect(() => evaluateConstant("")).toThrow();
    expect(() => evaluateConstant("1 +")).toThrow();
    expect(() => evaluateConstant("(1 + 2")).toThrow();
    expect(() => evaluateConstant("foo(2)")).toThrow(/不支持的函数/);
    expect(() => evaluateConstant("unknownVar")).toThrow(/未知变量/);
    expect(() => evaluateConstant("2 $ 3")).toThrow(/不支持的字符/);
    expect(() => evaluateConstant("1 2 )")).toThrow();
    expect(() => compileExpression("x")()).toThrow(/未知变量/);
  });

  it("formats numbers and non-finite values", () => {
    expect(formatNumber(Math.PI, 2)).toBe("3.14");
    expect(formatNumber(-0, 2)).toBe("0");
    expect(formatNumber(Number.NaN)).toBe("—");
    expect(formatNumber(Number.POSITIVE_INFINITY)).toBe("—");
  });

  it("returns non-finite results for division by zero", () => {
    expect(compileExpression("1/0")()).toBe(Number.POSITIVE_INFINITY);
  });
});
