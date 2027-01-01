// A06A: Line snap resolver extracted from LiveLineInput. Candidate tiers, refs,
// EPSILON same-point exclusion and legacy thresholds are unchanged; the metric
// (model or projected CSS) and tolerance unit come from the caller.
import type { CadPoint2, CadSketchEntity } from '../../contracts/document';
import {
  legacySnapScale, metricDistance, modelSnapMetric, sketchSnapMetric,
  type CameraAffine, type SnapMetric, type ToolSnapState,
} from './SketchScreenGeometry';
import { liveLineInteraction } from './LiveLineInteraction';
import type { LiveLinePointerContext, LiveLineSnap } from './LiveLineInteraction';

const EPSILON = 1e-6;

/** Existing solved geometry only (origin/midpoint are coordinate snaps, not
 * persisted constraints; the common contract proposal tracks that gap). */
export function resolveLiveLinePointer(
  point: CadPoint2, entities: readonly CadSketchEntity[],
  metric: SnapMetric, tolerance: number, enabled: boolean, spans?: ToolSnapState['spans'],
): LiveLinePointerContext {
  if (!enabled) return { point, snap: null };
  const state = liveLineInteraction.getSnapshot();
  const candidates: LiveLineSnap[] = [];
  if (state.chainStart && state.chainSegmentIds.length > 1) {
    candidates.push({ kind: 'chain-start', point: state.chainStart, ref: state.chainStartReference ?? undefined });
  }
  for (const entity of entities) {
    if (entity.type !== 'line') continue;
    const span = spans?.get(entity.id);
    if (!span || span.first) candidates.push({ kind: 'endpoint', point: entity.data.from, ref: { entityId: entity.id, point: 'a' } });
    if (!span || span.last) candidates.push({ kind: 'endpoint', point: entity.data.to, ref: { entityId: entity.id, point: 'b' } });
  }
  let snap: LiveLineSnap | null = null;
  let nearest = tolerance;
  for (const candidate of candidates) {
    if (state.from && metricDistance(modelSnapMetric, candidate.point, state.from) < EPSILON) continue;
    const delta = metricDistance(metric, point, candidate.point);
    if (delta < nearest || (delta === nearest && candidate.kind === 'chain-start')) {
      snap = candidate; nearest = delta;
    }
  }
  if (snap) return { point: snap.point, snap };
  if (metricDistance(metric, point, [0, 0]) <= tolerance) return { point: [0, 0], snap: { kind: 'origin', point: [0, 0] } };
  for (const entity of entities) {
    if (entity.type !== 'line' || spans?.has(entity.id)) continue;
    const midpoint: CadPoint2 = [
      (entity.data.from[0] + entity.data.to[0]) / 2,
      (entity.data.from[1] + entity.data.to[1]) / 2,
    ];
    const delta = metricDistance(metric, point, midpoint);
    if (delta < nearest) {
      nearest = delta;
      snap = { kind: 'midpoint', point: midpoint, sourceEntityId: entity.id };
    }
  }
  if (snap) return { point: snap.point, snap };
  if (state.from && metricDistance(metric, state.from, point) > tolerance * 2) {
    const horizontal: CadPoint2 = [point[0], state.from[1]];
    const vertical: CadPoint2 = [state.from[0], point[1]];
    // Rank the actual correction displacement in the metric (model or CSS);
    // legacy isotropic behavior and strict tie rejection are preserved.
    const hDist = metricDistance(metric, point, horizontal);
    const vDist = metricDistance(metric, point, vertical);
    if (hDist <= tolerance && hDist < vDist) {
      return { point: horizontal, snap: { kind: 'horizontal', point: horizontal } };
    }
    if (vDist <= tolerance && vDist < hDist) {
      return { point: vertical, snap: { kind: 'vertical', point: vertical } };
    }
  }
  return { point, snap: null };
}

/** Line tool: 9px CSS when the camera is live, exact legacy tolerance, fail-closed otherwise. */
export function resolveLineSnap(
  point: CadPoint2, state: ToolSnapState, affine: CameraAffine | null,
): LiveLinePointerContext {
  if (affine) return resolveLiveLinePointer(point, state.entities, sketchSnapMetric(affine), 9, state.snapEnabled, state.spans);
  if (state.mode !== 'legacy') return { point, snap: null };
  return resolveLiveLinePointer(point, state.entities, modelSnapMetric, legacySnapScale(state) * 9, state.snapEnabled, state.spans);
}
