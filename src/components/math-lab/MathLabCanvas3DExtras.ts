import {
  add3,
  cross3,
  isCircle3D,
  isSphere3D,
  isSurface3D,
  normalize3,
  projectPoint3,
  resolveCircle3,
  resolveSphere3,
  scale3,
  type Camera3D,
  type ProjectedPoint3,
  type SolidDocument,
  type Vec3,
} from "@/lib/geometry3d";
import { parametricSurfaceSamples3D, revolutionSurfaceSamples3D, ruledSurfaceSamples3D } from "@/lib/geometry3d-extended";
import { hexWithAlpha, type MathLabPalette } from "./palette";

interface Path3D {
  id: string;
  color: string;
  width: number;
  depth: number;
  points: ProjectedPoint3[];
  fill: boolean;
}

function projectedPath(points: Vec3[], camera: Camera3D, center: { x: number; y: number }): ProjectedPoint3[] {
  return points.map((point) => projectPoint3(point, camera, center));
}

function strokePath(ctx: CanvasRenderingContext2D, path: Path3D, palette: MathLabPalette, selected: boolean) {
  if (path.points.length < 2) return;
  ctx.beginPath();
  path.points.forEach((point, index) => {
    if (index === 0) ctx.moveTo(point.screenX, point.screenY);
    else ctx.lineTo(point.screenX, point.screenY);
  });
  if (path.fill) {
    ctx.closePath();
    ctx.fillStyle = hexWithAlpha(path.color, selected ? 0.24 : 0.1);
    ctx.fill();
  }
  ctx.strokeStyle = selected ? palette.selection : path.color;
  ctx.lineWidth = selected ? path.width + 1.2 : path.width;
  ctx.stroke();
}

/** 为新增三维对象生成经纬线框和曲面网格，仍由同一透视相机投影。 */
export function drawExtended3DObjects(
  ctx: CanvasRenderingContext2D,
  document: SolidDocument,
  camera: Camera3D,
  center: { x: number; y: number },
  palette: MathLabPalette,
  selectedId: string | null,
): void {
  const paths: Path3D[] = [];
  const push = (id: string, color: string, points: Vec3[], fill = false, width = 1.5) => {
    if (points.length < 2) return;
    const projected = projectedPath(points, camera, center);
    paths.push({ id, color, width, points: projected, depth: projected.reduce((sum, point) => sum + point.depth, 0) / projected.length, fill });
  };
  for (const object of document.objects) {
    if (!object.visible) continue;
    const color = object.style?.color ?? "#2c5a80";
    if (isSphere3D(object)) {
      const sphere = resolveSphere3(document, object);
      if (!sphere) continue;
      for (const normal of [{ x: 0, y: 0, z: 1 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }] as Vec3[]) {
        const axis = normalize3(cross3(normal, Math.abs(normal.z) > 0.5 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 0, z: 1 })) ?? { x: 1, y: 0, z: 0 };
        const other = normalize3(cross3(normal, axis)) ?? { x: 0, y: 1, z: 0 };
        for (const latitude of normal.z === 1 ? [-0.6, 0, 0.6] : [0]) {
          const radius = sphere.radius * Math.sqrt(1 - latitude * latitude);
          const ring = Array.from({ length: 65 }, (_, index) => {
            const angle = index / 64 * Math.PI * 2;
            return add3(sphere.center, add3(scale3(axis, Math.cos(angle) * radius), add3(scale3(other, Math.sin(angle) * radius), scale3(normal, latitude * sphere.radius))));
          });
          push(object.id, color, ring);
        }
      }
    } else if (isCircle3D(object)) {
      const circle = resolveCircle3(document, object);
      if (!circle) continue;
      const other = normalize3(cross3(circle.normal, circle.start)) ?? { x: 0, y: 1, z: 0 };
      const angle = object.kind === "arc" || object.kind === "sector"
        ? Math.acos(Math.max(-1, Math.min(1, circle.start.x * circle.end.x + circle.start.y * circle.end.y + circle.start.z * circle.end.z)))
        : Math.PI * 2;
      const count = object.kind === "arc" || object.kind === "sector" ? 48 : 80;
      const points = Array.from({ length: count + 1 }, (_, index) => {
        const theta = index / count * angle;
        return add3(circle.center, add3(scale3(circle.start, Math.cos(theta) * circle.radius), scale3(other, Math.sin(theta) * circle.radius)));
      });
      if (object.kind === "sector") points.push(circle.center);
      push(object.id, color, points, object.kind === "sector", 1.8);
    } else if (isSurface3D(object)) {
      const samples = object.kind === "parametric" ? parametricSurfaceSamples3D(object) : object.kind === "revolution" ? revolutionSurfaceSamples3D(document, object) : ruledSurfaceSamples3D(document, object);
      for (const indices of samples.indices) push(object.id, color, indices.map((index) => samples.points[index]), true, 0.65);
    }
  }
  paths.sort((a, b) => b.depth - a.depth);
  for (const path of paths) strokePath(ctx, path, palette, path.id === selectedId);
}
