// A06: one shared inverse pointer mapping for origin-plane Sketch stages.
// Reuses the exact A05 mapping/revision (A03/A04) used for forward presentation:
// results are finite, in the camera viewport, unclipped and bound to the live
// camera revision. Stale, edge-on, missing or invalid input returns null, so it
// can never reach point/selection/drag/commit. Legacy stages keep their own path.
// The React hook for shared layers lives in useSketchCameraPresentation (context owner).
import type { CameraSnapshot } from './LiveCameraSnapshot';
import type { SketchCameraMappingReady } from './SketchCameraMapping';

export type SketchPointerPoint = [number, number] | null;
const fin = (n: number) => Number.isFinite(n);

/** Per-event inverse: the live snapshot must still be the mapping's revision. */
export function sketchPointerPoint(
  mapping: SketchCameraMappingReady | null,
  live: CameraSnapshot | null,
  clientX: number,
  clientY: number,
): SketchPointerPoint {
  if (!mapping || live === null || live.revision !== mapping.revision) return null;
  if (!fin(clientX) || !fin(clientY)) return null;
  const hit = mapping.clientToPlane(clientX, clientY);
  if (!hit.ok) return null;
  if (!fin(hit.x) || !fin(hit.y)) return null;
  return [hit.x, hit.y];
}

/** Gate predicate: ready only for a live, inverse-capable (not edge-on) camera.
 * The camera world Z axis is view row 2 (elements 2/6/10, column-major), not column 8/9/10. */
export function sketchInverseReady(
  mapping: SketchCameraMappingReady | null,
  live: CameraSnapshot | null,
  normal: readonly [number, number, number] | null,
): boolean {
  if (!mapping || live === null || !normal || live.revision !== mapping.revision) return false;
  const v = live.viewMatrix;
  if (!fin(v[2]) || !fin(v[6]) || !fin(v[10])) return false;
  const d = Math.abs(v[2] * normal[0] + v[6] * normal[1] + v[10] * normal[2]);
  const dl = Math.hypot(v[2], v[6], v[10]);
  const nl = Math.hypot(normal[0], normal[1], normal[2]);
  return dl > 0 && nl > 0 && d / (dl * nl) > 1e-8;
}
