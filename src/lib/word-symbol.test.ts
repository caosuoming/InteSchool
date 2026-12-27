import { describe, expect, it } from "vitest";
import { decodeWordSymbol, normalizeWordSymbolText } from "./word-symbol";

describe("legacy Word Symbol font", () => {
  it("decodes Word's private-use and byte-indexed subset symbols", () => {
    expect(decodeWordSymbol("Symbol", "F0CC")).toBe("⊂");
    expect(decodeWordSymbol("Symbol", "00CD")).toBe("⊆");
    expect(decodeWordSymbol("Symbol", "F0C9")).toBe("⊃");
    expect(decodeWordSymbol("Cambria Math", "228A")).toBe("⊊");
  });

  it("maps common math, arrows, geometry and bullets without returning unknown PUA glyphs", () => {
    expect(normalizeWordSymbolText("\uf0b6\uf0b9\uf0de\uf0b7\uf0d0\uf0e8", "Symbol")).toBe("∂≠⇒•∠∫");
    expect(normalizeWordSymbolText("\uf020\uf031", "Symbol")).toBe(" 1");
    expect(decodeWordSymbol("Symbol", "F0A3")).toBe("≤");
    expect(normalizeWordSymbolText("\uf000", "Symbol")).toBe("□");
  });

  it("only rewrites font-identified legacy text, not arbitrary private-use characters", () => {
    expect(normalizeWordSymbolText("M\uF0CCQ", "Symbol")).toBe("M⊂Q");
    expect(normalizeWordSymbolText("M\uF0CCQ", "Calibri")).toBe("M\uF0CCQ");
    expect(decodeWordSymbol("Wingdings", "F0CC")).toBeNull();
    expect(decodeWordSymbol("Symbol", "not-hex")).toBeNull();
  });
});
