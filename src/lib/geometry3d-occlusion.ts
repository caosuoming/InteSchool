import { isEdge3D, isFace3D, projectPoint3, resolvePoint3, solidPoints, type Camera3D, type ProjectedPoint3, type SolidDocument } from "./geometry3d";

interface OcclusionTriangle {
  points: ProjectedPoint3[];
}

function triangleDepthAt(triangle: ProjectedPoint3[], x: number, y: number): number | null {
  const [a, b, c] = triangle;
  const denominator = (b.screenY - c.screenY) * (a.screenX - c.screenX)
    + (c.screenX - b.screenX) * (a.screenY - c.screenY);
  if (Math.abs(denominator) < 1e-8) return null;
  const first = ((b.screenY - c.screenY) * (x - c.screenX)
    + (c.screenX - b.screenX) * (y - c.screenY)) / denominator;
  const second = ((c.screenY - a.screenY) * (x - c.screenX)
    + (a.screenX - c.screenX) * (y - c.screenY)) / denominator;
  const third = 1 - first - second;
  if (first < -1e-6 || second < -1e-6 || third < -1e-6) return null;
  return first * a.depth + second * b.depth + third * c.depth;
}

/**
 * 根据当前相机判断棱是否被实体面遮挡；端点共面不算遮挡。
 * 面的 visible 仅决定是否填充：隐藏面后仍保留立体边界，
 * 因此几何面仍参与遮挡计算，背面棱不会因为关闭填充而误变实线。
 */
export function isEdgeOccluded3D(
  document: SolidDocument,
  edgeId: string,
  camera: Camera3D,
  center: { x: number; y: number },
): boolean {
  const edge = document.objects.find((object) => object.id === edgeId);
  if (!edge || !isEdge3D(edge)) return false;
  const first = resolvePoint3(document, edge.parents[0]);
  const second = resolvePoint3(document, edge.parents[1]);
  if (!first || !second) return false;
  const from = projectPoint3(first, camera, center);
  const to = projectPoint3(second, camera, center);
  const triangles: OcclusionTriangle[] = [];
  for (const face of document.objects) {
    if (!isFace3D(face)) continue;
    const points = solidPoints(document, face)
      .map((point) => projectPoint3(point, camera, center));
    for (let index = 1; index + 1 < points.length; index += 1) {
      triangles.push({ points: [points[0], points[index], points[index + 1]] });
    }
  }
  let hiddenSamples = 0;
  const sampleCount = 17;
  for (let index = 1; index < sampleCount - 1; index += 1) {
    const ratio = index / (sampleCount - 1);
    const x = from.screenX + (to.screenX - from.screenX) * ratio;
    const y = from.screenY + (to.screenY - from.screenY) * ratio;
    const depth = from.depth + (to.depth - from.depth) * ratio;
    if (triangles.some(({ points }) => {
      const faceDepth = triangleDepthAt(points, x, y);
      return faceDepth !== null && faceDepth < depth - 0.035;
    })) hiddenSamples += 1;
  }
  return hiddenSamples >= Math.ceil((sampleCount - 2) / 2);
}
