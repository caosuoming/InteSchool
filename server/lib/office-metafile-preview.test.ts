// @vitest-environment node

import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { renderOfficeMetafilePreview, officeMetafileFailurePng } from "./office-metafile-preview.js";

function simpleWmf(): Buffer {
  const data = Buffer.alloc(60);
  data.writeUInt32LE(0x9ac6cdd7, 0);
  data.writeInt16LE(0, 6);
  data.writeInt16LE(0, 8);
  data.writeInt16LE(120, 10);
  data.writeInt16LE(60, 12);
  data.writeUInt16LE(96, 14);
  data.writeUInt16LE(1, 22);
  data.writeUInt16LE(9, 24);
  data.writeUInt16LE(0x300, 26);
  data.writeUInt32LE(30, 28);
  data.writeUInt16LE(0, 32);
  data.writeUInt32LE(7, 34);
  data.writeUInt16LE(0, 38);
  data.writeUInt32LE(7, 40);
  data.writeUInt16LE(0x041b, 44); // META_RECTANGLE
  data.writeInt16LE(50, 46);
  data.writeInt16LE(100, 48);
  data.writeInt16LE(10, 50);
  data.writeInt16LE(10, 52);
  data.writeUInt32LE(3, 54);
  data.writeUInt16LE(0, 58); // META_EOF
  return data;
}

describe("server-side Office metafile preview", () => {
  it("converts a valid WMF record stream to a decodable PNG", async () => {
    const result = await renderOfficeMetafilePreview(simpleWmf(), "wmf", "equation.wmf");
    expect(result).toMatchObject({ converted: true, fileName: "equation.png" });
    expect(result.data.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const zip = new JSZip();
    zip.file("equation.png", result.data);
    await expect(zip.file("equation.png")!.async("nodebuffer")).resolves.toEqual(result.data);
  });

  it("returns a readable PNG placeholder rather than a broken metafile", async () => {
    const result = await renderOfficeMetafilePreview(Buffer.from("not an EMF"), "emf", "formula.emf");
    expect(result).toMatchObject({ converted: false, fileName: "formula.png" });
    expect(result.data.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    expect(result.data).toEqual(officeMetafileFailurePng());
  });
});
