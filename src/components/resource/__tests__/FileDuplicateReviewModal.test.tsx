import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { FileDuplicateReviewModal, type UploadFileDuplicateConflict } from "../FileDuplicateReviewModal";
import type { FileNameDuplicateMatch } from "@/lib/file-name-duplicate";

function match(
  candidate: { id: string; title: string; fileName: string; fileSize?: number },
  nameSimilarity: number,
  sizeSimilarity?: number,
): FileNameDuplicateMatch {
  return {
    candidate,
    nameSimilarity,
    sizeSimilarity,
    similarity: sizeSimilarity === undefined
      ? nameSimilarity
      : 0.7 * nameSimilarity + 0.3 * sizeSimilarity,
  };
}

function conflictWith(matches: FileNameDuplicateMatch[], size = 1_000): UploadFileDuplicateConflict {
  return {
    id: "conflict-1",
    file: new File(["x".repeat(size)], "2026年12月18日高中数学作业.docx", { type: "application/msword" }),
    title: "2026年12月18日高中数学作业",
    matches,
  };
}

const first = { id: "first", title: "first", fileName: "first.docx", fileSize: 1_100_000 };
const second = { id: "second", title: "second", fileName: "second.docx", fileSize: 1_050_000 };
const third = { id: "third", title: "third", fileName: "third.docx", fileSize: 5_200_000 };

describe("FileDuplicateReviewModal", () => {
  it("sorts matches by file name similarity and shows only the top two until expanded", async () => {
    const user = userEvent.setup();
    render(
      <FileDuplicateReviewModal
        conflicts={[conflictWith([
          match(third, 0.81, 0.91),
          match(second, 0.95, 0.95),
          match(first, 0.96, 0.99),
        ])]}
        onClose={() => undefined}
        onConfirm={() => undefined}
      />,
    );

    const body = screen.getByText("资源库中的相似文件").closest("section")!;
    const names = () => Array.from(body.querySelectorAll(".font-medium")).map((node) => node.textContent);
    expect(names().some((text) => text?.includes("third"))).toBe(false);
    const firstIndex = names().findIndex((text) => text?.includes("first"));
    const secondIndex = names().findIndex((text) => text?.includes("second"));
    expect(firstIndex).toBeGreaterThanOrEqual(0);
    expect(secondIndex).toBeGreaterThan(firstIndex);

    await user.click(screen.getByRole("button", { name: "展开其余 1 个相似文件" }));
    expect(names().some((text) => text?.includes("third"))).toBe(true);

    await user.click(screen.getByRole("button", { name: "收起其余相似文件" }));
    expect(names().some((text) => text?.includes("third"))).toBe(false);
  });

  it("drops matches that fail the 80% name or 90% size threshold", () => {
    render(
      <FileDuplicateReviewModal
        conflicts={[conflictWith([
          match(first, 0.79, 1),
          match(second, 1, 0.89),
          match(third, 1, undefined),
        ])]}
        onClose={() => undefined}
        onConfirm={() => undefined}
      />,
    );

    const body = screen.getByText("资源库中的相似文件").closest("section")!;
    const names = Array.from(body.querySelectorAll(".font-medium")).map((node) => node.textContent);
    expect(names.some((text) => text?.includes("first"))).toBe(false);
    expect(names.some((text) => text?.includes("second"))).toBe(false);
    expect(names.some((text) => text?.includes("third"))).toBe(false);
    expect(screen.queryByRole("button", { name: /展开其余/ })).not.toBeInTheDocument();
  });

  it("highlights the differing part of names and differing file sizes", () => {
    render(
      <FileDuplicateReviewModal
        conflicts={[conflictWith([match(
          {
            id: "existing",
            title: "2026年12月8日高中数学作业",
            fileName: "2026年12月8日高中数学作业.docx",
            fileSize: 1_050,
          },
          0.9,
          0.95,
        )], 1_000)]}
        onClose={() => undefined}
        onConfirm={() => undefined}
      />,
    );

    const marks = Array.from(document.body.querySelectorAll("mark")).map((node) => node.textContent);
    expect(marks).toContain("1");
    expect(marks).toContain("此处缺失");
    expect(marks).toContain("1.0 KB");
    expect(screen.getByText(/文件名相似 90%/)).toBeInTheDocument();
  });

  it("keeps names with identical text unmarked", () => {
    render(
      <FileDuplicateReviewModal
        conflicts={[conflictWith([match(
          {
            id: "same",
            title: "2026年12月18日高中数学作业",
            fileName: "2026年12月18日高中数学作业.docx",
            fileSize: 1_000,
          },
          1,
          1,
        )], 1_000)]}
        onClose={() => undefined}
        onConfirm={() => undefined}
      />,
    );

    expect(document.body.querySelectorAll("mark")).toHaveLength(0);
    expect(screen.getByText("同名同大小")).toBeInTheDocument();
  });

  it("explains the 80% / 90% rule in the dialog description", () => {
    render(
      <FileDuplicateReviewModal
        conflicts={[conflictWith([match(first, 0.95, 0.95)])]}
        onClose={() => undefined}
        onConfirm={() => undefined}
      />,
    );

    expect(screen.getByText(/文件名相似 80% 以上且文件大小接近 90% 以上/)).toBeInTheDocument();
  });
});
