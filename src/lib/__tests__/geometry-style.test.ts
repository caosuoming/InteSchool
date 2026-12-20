import { describe, expect, it } from "vitest";
import {
  STYLE_LIMITS,
  clampStyleNumber,
  mergeGeoStyle,
  normalizeColor,
  normalizeObjectLabel,
  sanitizeGeoStyle,
  styleCapabilities,
} from "@/lib/geometry-style";

describe("geometry-style", () => {
  it("normalizes 3/6-digit hex colors and rejects others", () => {
    expect(normalizeColor("#ABC")).toBe("#aabbcc");
    expect(normalizeColor(" #D4A24C ")).toBe("#d4a24c");
    expect(normalizeColor("red")).toBeUndefined();
    expect(normalizeColor(123)).toBeUndefined();
    expect(normalizeColor("#12345")).toBeUndefined();
  });

  it("clamps numeric style values into the allowed range", () => {
    expect(clampStyleNumber(5, STYLE_LIMITS.lineWidth)).toBe(5);
    expect(clampStyleNumber(99, STYLE_LIMITS.lineWidth)).toBe(STYLE_LIMITS.lineWidth.max);
    expect(clampStyleNumber(-3, STYLE_LIMITS.fillOpacity)).toBe(0);
    expect(clampStyleNumber("2.5", STYLE_LIMITS.lineWidth)).toBe(2.5);
    expect(clampStyleNumber(Number.NaN, STYLE_LIMITS.lineWidth)).toBeUndefined();
    expect(clampStyleNumber("abc", STYLE_LIMITS.pointSize)).toBeUndefined();
  });

  it("sanitizes unknown style payloads", () => {
    expect(sanitizeGeoStyle(undefined)).toEqual({});
    expect(sanitizeGeoStyle("bad")).toEqual({});
    expect(sanitizeGeoStyle({
      color: "#FF0000",
      lineWidth: 100,
      pointSize: 0,
      fillOpacity: 2,
      showLabel: false,
      extra: "ignored",
    })).toEqual({
      color: "#ff0000",
      lineWidth: STYLE_LIMITS.lineWidth.max,
      pointSize: STYLE_LIMITS.pointSize.min,
      fillOpacity: 1,
      showLabel: false,
    });
    expect(sanitizeGeoStyle({ color: "bad", lineWidth: null, showLabel: "yes" })).toEqual({});
  });

  it("merges patches and clears fields passed as null", () => {
    const base = { color: "#d4a24c", lineWidth: 3, showLabel: true };
    expect(mergeGeoStyle(base, { lineWidth: 5 })).toEqual({ color: "#d4a24c", lineWidth: 5, showLabel: true });
    expect(mergeGeoStyle(base, { color: null })).toEqual({ lineWidth: 3, showLabel: true });
    expect(mergeGeoStyle(base, { color: "#2c5a80", lineWidth: null, fillOpacity: 0.4 }))
      .toEqual({ color: "#2c5a80", showLabel: true, fillOpacity: 0.4 });
    expect(mergeGeoStyle(undefined, null)).toEqual({});
  });

  it("normalizes labels and rejects blank input", () => {
    expect(normalizeObjectLabel("  A1  ")).toBe("A1");
    expect(normalizeObjectLabel("   ")).toBeUndefined();
    expect(normalizeObjectLabel(undefined)).toBeUndefined();
    expect(normalizeObjectLabel("x".repeat(40))).toHaveLength(32);
  });

  it("exposes per-kind capabilities", () => {
    const point = styleCapabilities("point");
    expect(point.pointSize).toBe(true);
    expect(point.lineWidth).toBe(false);
    expect(point.fillOpacity).toBe(false);

    const linear = styleCapabilities("linear");
    expect(linear.lineWidth).toBe(true);
    expect(linear.pointSize).toBe(false);
    expect(linear.showLabel).toBe(false);

    expect(styleCapabilities("polygon").fillOpacity).toBe(true);
    expect(styleCapabilities("face3d").fillOpacity).toBe(true);
    expect(styleCapabilities("edge3d").lineWidth).toBe(true);
    expect(styleCapabilities("measure3d").showLabel).toBe(true);
    // 未知类型回退为点能力，保证面板不崩。
    expect(styleCapabilities("mystery" as never)).toEqual(point);
  });
});
