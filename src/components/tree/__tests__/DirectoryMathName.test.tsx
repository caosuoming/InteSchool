import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { DirectoryMathName, DirectoryMathNameInput } from "../DirectoryMathName";

function Editor() {
  const [value, setValue] = useState("集合");
  return <DirectoryMathNameInput value={value} onChange={setValue} />;
}

describe("directory math names", () => {
  it("renders explicit formulas and preserves ordinary text without interpreting HTML", () => {
    const { container } = render(<DirectoryMathName>{String.raw`<img src=x> 函数 $x^{2}$、$a_n$、$\frac{a}{b}$、$\sqrt{x}$`}</DirectoryMathName>);
    expect(container.querySelectorAll(".katex")).toHaveLength(4);
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toContain("<img src=x> 函数");
  });
  it("inserts a formula at the cursor and previews it", () => {
    render(<Editor />);
    const input = screen.getByLabelText("节点名称") as HTMLInputElement;
    input.setSelectionRange(2, 2);
    fireEvent.click(screen.getByRole("button", { name: "分式" }));
    expect(input.value).toBe(String.raw`集合$\frac{a}{b}$`);
    expect(screen.getByLabelText("名称预览").querySelector(".katex")).not.toBeNull();
  });
});
