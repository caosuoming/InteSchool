// @vitest-environment node

import { EventEmitter } from "node:events";
import type { ChildProcess } from "node:child_process";
import { basename, extname } from "node:path";
import JSZip from "jszip";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { convertMathTypeDocxToOmml } from "./mathtype-docx.js";

const spawnMock = vi.hoisted(() => vi.fn());
vi.mock("node:child_process", () => ({ spawn: spawnMock }));

const MATHML = '<math xmlns="http://www.w3.org/1998/Math/MathML"><mi>x</mi></math>';

function fakeRuby(invalidBatch: (paths: string[], call: number) => boolean): void {
  spawnMock.mockImplementation((command: string, args: string[]) => {
    const paths = command === "ruby" ? args.slice(3) : [];
    const child = new EventEmitter() as ChildProcess;
    Object.assign(child, { stdout: new EventEmitter(), stderr: new EventEmitter(), kill: vi.fn(() => true) });
    setImmediate(() => {
      if (command !== "ruby") {
        child.stderr.emit("data", Buffer.from("旧版转换器在测试中不可用"));
        child.emit("close", 1);
        return;
      }
      const invalid = invalidBatch(paths, spawnMock.mock.calls.length);
      const payload = Object.fromEntries(paths.map((path) => {
        const id = basename(path, extname(path));
        return [id, { mathml: MATHML.replace("<mi>x</mi>", `<mi>${id}</mi>`) }];
      }));
      child.stdout.emit("data", Buffer.from(invalid ? "{" : JSON.stringify(payload)));
      child.emit("close", 0);
    });
    return child;
  });
}

async function docxWithEquations(count: number): Promise<Buffer> {
  const zip = new JSZip();
  const objects = Array.from({ length: count }, (_, index) => {
    const id = index + 1;
    return `<w:p><w:r><w:t>第${id}题：</w:t></w:r><w:r><w:object>`
      + `<v:shape><v:imagedata r:id="rIdPreview${id}"/></v:shape>`
      + `<o:OLEObject Type="Embed" ProgID="Equation.DSMT4" r:id="rIdEquation${id}"/>`
      + "</w:object></w:r></w:p>";
  }).join("");
  const relationships = Array.from({ length: count }, (_, index) => {
    const id = index + 1;
    return `<Relationship Id="rIdEquation${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/oleObject" Target="embeddings/equation${id}.bin"/>`
      + `<Relationship Id="rIdPreview${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/equation${id}.wmf"/>`;
  }).join("");
  zip.file("word/document.xml", `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:v="urn:schemas-microsoft-com:vml"><w:body>${objects}</w:body></w:document>`);
  zip.file("word/_rels/document.xml.rels", `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relationships}</Relationships>`);
  for (let id = 1; id <= count; id += 1) {
    zip.file(`word/embeddings/equation${id}.bin`, Buffer.from(`tiny synthetic equation ${id}`));
    zip.file(`word/media/equation${id}.wmf`, Buffer.from(`tiny synthetic preview ${id}`));
  }
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

describe("MathType converter batch failure isolation", () => {
  beforeEach(() => spawnMock.mockReset());

  it("converts all 132 formulas, including the final batch, when oversized batches return broken JSON", async () => {
    fakeRuby((paths) => paths.length > 24);
    const result = await convertMathTypeDocxToOmml(await docxWithEquations(132));
    expect(result).toMatchObject({ detectedCount: 132, convertedCount: 132, failedCount: 0 });
    expect(spawnMock.mock.calls.every(([, args]) => (args as string[]).slice(3).length <= 24)).toBe(true);
    const zip = await JSZip.loadAsync(result.buffer);
    const documentXml = await zip.file("word/document.xml")!.async("string");
    expect(documentXml).toContain(">rIdEquation132</m:t>");
    expect(documentXml).not.toContain('r:id="rIdEquation132"');
  });

  it("retries a failed small batch once per formula and only retains an individually failing formula", async () => {
    let failedBatch = false;
    fakeRuby((paths) => {
      if (paths.length > 1 && !failedBatch && paths.some((path) => ["rIdEquation48.bin", "rIdEquation48.wmf"].includes(basename(path)))) {
        failedBatch = true;
        return true;
      }
      return paths.length === 1 && ["rIdEquation48.bin", "rIdEquation48.wmf"].includes(basename(paths[0]));
    });
    const result = await convertMathTypeDocxToOmml(await docxWithEquations(49));
    expect(failedBatch).toBe(true);
    expect(result).toMatchObject({ detectedCount: 49, convertedCount: 48, failedCount: 1 });
    const zip = await JSZip.loadAsync(result.buffer);
    const documentXml = await zip.file("word/document.xml")!.async("string");
    expect(documentXml).toContain(">rIdEquation49</m:t>");
    expect(documentXml).toContain('r:id="rIdEquation48"');
    expect(result.warnings).toContain("有 1 个 MathType 公式保留为原始对象");
  });
});
