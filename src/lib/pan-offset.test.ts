import { describe, expect, it } from "vitest";
import { PAN_MIN_VISIBLE, clampPanOffset, clampPanPoint, panLimit } from "./pan-offset";

describe("panLimit", () => {
  it("lets content travel until only a sliver stays on screen", () => {
    expect(panLimit(1000, 1000)).toBe(1000 - PAN_MIN_VISIBLE);
    expect(panLimit(3000, 1000)).toBe(2000 - PAN_MIN_VISIBLE);
    expect(panLimit(400, 1000)).toBe(700 - PAN_MIN_VISIBLE);
  });

  it("never returns a negative limit for tiny viewports", () => {
    expect(panLimit(0, 0)).toBe(0);
    expect(panLimit(10, 20, 48)).toBe(0);
  });
});

describe("clampPanOffset", () => {
  it("keeps small movements and clamps large ones in both directions", () => {
    expect(clampPanOffset(120, 1000, 1000)).toBe(120);
    expect(clampPanOffset(-120, 1000, 1000)).toBe(-120);
    expect(clampPanOffset(5000, 1000, 1000)).toBe(1000 - PAN_MIN_VISIBLE);
    expect(clampPanOffset(-5000, 1000, 1000)).toBe(-(1000 - PAN_MIN_VISIBLE));
  });

  it("allows the content edge to pass the screen edge", () => {
    const limit = clampPanOffset(10_000, 800, 1200);
    expect(limit).toBeGreaterThan(1200 / 2);
    expect(limit).toBe((1200 + 800) / 2 - PAN_MIN_VISIBLE);
  });

  it("falls back to zero for non-finite input", () => {
    expect(clampPanOffset(Number.NaN, 100, 100)).toBe(0);
    expect(clampPanOffset(Number.POSITIVE_INFINITY, 100, 100)).toBe(0);
  });
});

describe("clampPanPoint", () => {
  it("clamps both axes independently", () => {
    expect(clampPanPoint({ x: 4000, y: -30 }, { width: 1000, height: 500 }, { width: 1000, height: 800 }))
      .toEqual({ x: 1000 - PAN_MIN_VISIBLE, y: -30 });
  });
});
