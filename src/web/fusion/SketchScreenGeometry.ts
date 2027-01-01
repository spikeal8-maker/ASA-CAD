// A06A: stage-local CSS projection, metric and counter-transform from the
// current camera presentation. The presentation matrix maps SVG user space
// (sketch x, -y) to stage-local CSS; callers choose camera or legacy, never both.
import type { CadPoint2, CadSketchEntity } from '../../contracts/document';
import type { CurveSpans } from '../sketchShapes/CurveSpans';

export interface CameraAffine {
  a: number; b: number; c: number; d: number; e: number; f: number;
}

/** Signed offset of (b - a) in a snap metric's own space (model units or CSS px). */
export interface SnapMetric {
  delta(a: CadPoint2, b: CadPoint2): { x: number; y: number };
}

/** The exact legacy metric: model-space offsets. */
export const modelSnapMetric: SnapMetric = {
  delta: (a, b) => ({ x: b[0] - a[0], y: b[1] - a[1] }),
};

/** Live stage state used by direct-tool snap routing (stage `current` entry + rect). */
export interface ToolSnapState {
  entities: readonly CadSketchEntity[];
  spans?: CurveSpans;
  step: number;
  snapEnabled: boolean;
  viewport: { span: number };
  mode: 'legacy' | 'camera';
  rect?: { width: number; height: number } | null;
}

/** Exact legacy span/short-edge scale for the legacy snap tolerance. */
export const legacySnapScale = (state: ToolSnapState) =>
  state.viewport.span / Math.max(1, Math.min(state.rect?.width ?? 700, state.rect?.height ?? 700));

/** CSS px between two sketch points; anisotropic axes keep their own scales. */
export function sketchSnapMetric(cam: CameraAffine): SnapMetric {
  return {
    delta: (a, b) => ({
      x: cam.a * (b[0] - a[0]) - cam.c * (b[1] - a[1]),
      y: cam.b * (b[0] - a[0]) - cam.d * (b[1] - a[1]),
    }),
  };
}

export function metricDistance(metric: SnapMetric, a: CadPoint2, b: CadPoint2): number {
  const d = metric.delta(a, b);
  return Math.hypot(d.x, d.y);
}

/** SVG user-space point (x, -y convention) -> stage-local CSS point. */
export function projectSvgPoint(cam: CameraAffine, x: number, y: number): { x: number; y: number } {
  return { x: cam.a * x + cam.c * y + cam.e, y: cam.b * x + cam.d * y + cam.f };
}

/** Sketch point -> stage-local CSS point. */
export function projectSketchPoint(cam: CameraAffine, point: CadPoint2): { x: number; y: number } {
  return projectSvgPoint(cam, point[0], -point[1]);
}

/** Inverse affine for counter-transforming screen-space text inside a world group. */
export function inverseMatrix(cam: CameraAffine): string | null {
  const det = cam.a * cam.d - cam.b * cam.c;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return null;
  const a = cam.d / det, b = -cam.b / det, c = -cam.c / det, d = cam.a / det;
  return `matrix(${a} ${b} ${c} ${d} ${(cam.c * cam.f - cam.e * cam.d) / det} ${(cam.b * cam.e - cam.a * cam.f) / det})`;
}
