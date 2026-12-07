import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { QuestionDemonstrations } from "./QuestionDemonstrations";
import type { QuestionDemonstration } from "@/types";

describe("QuestionDemonstrations", () => {
  it("embeds the first file and switches to another by its remark", () => {
    const items: QuestionDemonstration[] = [
      { materialId: "1", title: "demo.html", type: "webpage", fileUrl: "/api/files/1", remark: "几何演示", content: "" },
      { materialId: "2", title: "diagram.png", type: "image", fileUrl: "/api/files/2", remark: "图示", content: "" },
    ];
    render(<QuestionDemonstrations items={items} />);
    expect(screen.getByTitle("几何演示")).toHaveAttribute("src", "/api/files/1");
    expect(screen.getByTitle("几何演示")).toHaveAttribute("sandbox", "allow-scripts");
    fireEvent.click(screen.getByRole("button", { name: "图示" }));
    expect(screen.getByAltText("图示")).toHaveAttribute("src", expect.stringContaining("/api/files/2"));
    expect(screen.queryByTitle("几何演示")).toBeNull();
  });

  it("does not embed an unsafe URL", () => {
    render(<QuestionDemonstrations items={[{ materialId: "x", title: "bad", remark: "", type: "webpage", content: "", fileUrl: "javascript:alert(1)" }]} />);
    expect(screen.queryByTitle("bad")).toBeNull();
    expect(screen.getByText("素材文件暂不可用")).toBeInTheDocument();
  });
});
