import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { addCuboid } from "@/lib/geometry3d";
import { mathLabPalette } from "@/components/math-lab/palette";
import { GeoCanvas3D } from "@/components/math-lab/GeoCanvas3D";

function mockContext() {
  const noop = vi.fn();
  const setLineDash = vi.fn();
  return new Proxy({ setLineDash, measureText: () => ({ width: 20 }) } as Record<string, unknown>, {
    get: (target, property) => property in target ? target[property as string] : noop,
    set: (target, property, value) => {
      target[property as string] = value;
      return true;
    },
  });
}

describe("GeoCanvas3D 立体几何显示", () => {
  it("隐藏全部面后仍绘制背棱虚线，原坐标系可独立关闭", () => {
    const context = mockContext();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);
    const document = {
      objects: addCuboid({ objects: [] }).document.objects.map((object) => object.type === "face3d" ? { ...object, visible: false } : object),
    };
    render(<GeoCanvas3D document={document} tool="move" pendingIds={[]} selectedId={null}
      palette={mathLabPalette("light")} showGrid showAxes={false}
      onShowGridChange={vi.fn()} onPointPicked={vi.fn()} onFaceComplete={vi.fn()}
      onSelectObject={vi.fn()} onPointDrag={vi.fn()} />);
    expect(screen.getByTestId("geo-canvas-3d-container").getAttribute("data-hidden-edge-ids")).not.toBe("");
    expect((context.setLineDash as ReturnType<typeof vi.fn>).mock.calls.some(([dash]) => Array.isArray(dash) && dash.length > 0)).toBe(true);
  });
});
