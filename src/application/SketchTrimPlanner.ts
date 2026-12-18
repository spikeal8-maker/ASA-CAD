import type {
  CadPoint2, CadSketchArcData, CadSketchCircleEntity, CadSketchEntity, CadSketchLineEntity,
} from '../contracts/document';
import type { CadSketchEntityId } from '../contracts/ids';
import {
  MIN_LENGTH, TWO_PI, angleDelta, angleTol, arcData, arcPickParam,
  chooseInterval, copyPoint, curveFromEntity, dedupeSorted,
  isFinitePoint, lineParamOfPoint, normalizeAngle, pointOnLine,
  trimExtendFailure,
  type ArcCurve, type CircleCurve, type EndpointUse, type LineCurve,
  type SketchTrimExtendFailure, type SupportHit,
} from './SketchCurveGeometry';
import { detectOverlap, supportIntersections } from './SketchCurveIntersections';

export type { EndpointUse };

export interface SketchTrimPlan {
  ok: true;
  primary: CadSketchEntity;
  secondary:
    | { type: 'line'; data: Extract<CadSketchEntity, { type: 'line' }>['data'] }
    | { type: 'arc'; data: CadSketchArcData }
    | null;
  endpointUse: { a: EndpointUse; b: EndpointUse };
  oldType: CadSketchEntity['type'];
  newType: CadSketchEntity['type'];
}

function trimLine(
  entity: CadSketchLineEntity, curve: LineCurve, hits: readonly SupportHit[], pick: CadPoint2,
): SketchTrimPlan | SketchTrimExtendFailure {
  const tEps = Math.max(1e-12, 1e-7 / curve.len);
  const values = dedupeSorted(
    hits.map((hit) => hit.targetParam).filter((t) => t > tEps && t < 1 - tEps), tEps,
  );
  if (!values.length) return trimExtendFailure('NO_INTERSECTIONS');
  const pickT = Math.max(0, Math.min(1, lineParamOfPoint(curve, pick)));
  const interval = chooseInterval(values, 1, pickT);
  const data = entity.data;
  if (interval === 0) {
    const from = pointOnLine(curve, values[0]);
    if (Math.hypot(data.to[0] - from[0], data.to[1] - from[1]) <= MIN_LENGTH) return trimExtendFailure('DEGENERATE');
    return { ok: true, oldType: 'line', newType: 'line', endpointUse: { a: 'drop', b: 'keep' }, secondary: null,
      primary: { id: entity.id, type: 'line', data: { ...data, from, to: copyPoint(data.to) } } };
  }
  if (interval === values.length) {
    const to = pointOnLine(curve, values[values.length - 1]);
    if (Math.hypot(to[0] - data.from[0], to[1] - data.from[1]) <= MIN_LENGTH) return trimExtendFailure('DEGENERATE');
    return { ok: true, oldType: 'line', newType: 'line', endpointUse: { a: 'keep', b: 'drop' }, secondary: null,
      primary: { id: entity.id, type: 'line', data: { ...data, from: copyPoint(data.from), to } } };
  }
  const left = pointOnLine(curve, values[interval - 1]);
  const right = pointOnLine(curve, values[interval]);
  if (Math.hypot(left[0] - data.from[0], left[1] - data.from[1]) <= MIN_LENGTH ||
      Math.hypot(data.to[0] - right[0], data.to[1] - right[1]) <= MIN_LENGTH) return trimExtendFailure('DEGENERATE');
  return { ok: true, oldType: 'line', newType: 'line', endpointUse: { a: 'keep', b: 'secondary' },
    secondary: { type: 'line', data: { ...data, from: right, to: copyPoint(data.to) } },
    primary: { id: entity.id, type: 'line', data: { ...data, from: copyPoint(data.from), to: left } } };
}

function trimArc(
  entity: Extract<CadSketchEntity, { type: 'arc' }>, curve: ArcCurve,
  hits: readonly SupportHit[], pick: CadPoint2,
): SketchTrimPlan | SketchTrimExtendFailure {
  const tolerance = angleTol(curve.radius);
  const values: number[] = [];
  for (const hit of hits) {
    const delta = angleDelta(curve.start, hit.targetParam);
    const normalized = delta > TWO_PI - tolerance ? 0 : delta;
    if (normalized > tolerance && normalized < curve.sweep - tolerance) values.push(normalized);
  }
  const sorted = dedupeSorted(values, tolerance);
  if (!sorted.length) return trimExtendFailure('NO_INTERSECTIONS');
  const interval = chooseInterval(sorted, curve.sweep, arcPickParam(curve, pick));
  const data = entity.data;
  const buildPrimary = (startOffset: number, sweep: number): CadSketchArcData | null =>
    arcData(data.center, data.radius, curve.start + startOffset, sweep);
  if (interval === 0) {
    const next = buildPrimary(sorted[0], curve.sweep - sorted[0]);
    if (!next) return trimExtendFailure('DEGENERATE');
    return { ok: true, oldType: 'arc', newType: 'arc', endpointUse: { a: 'drop', b: 'keep' }, secondary: null,
      primary: { id: entity.id, type: 'arc', data: next } };
  }
  if (interval === sorted.length) {
    const next = buildPrimary(0, sorted[sorted.length - 1]);
    if (!next) return trimExtendFailure('DEGENERATE');
    return { ok: true, oldType: 'arc', newType: 'arc', endpointUse: { a: 'keep', b: 'drop' }, secondary: null,
      primary: { id: entity.id, type: 'arc', data: next } };
  }
  const left = sorted[interval - 1], right = sorted[interval];
  const primary = buildPrimary(0, left);
  const secondary = arcData(data.center, data.radius, curve.start + right, curve.sweep - right);
  if (!primary || !secondary) return trimExtendFailure('DEGENERATE');
  return { ok: true, oldType: 'arc', newType: 'arc', endpointUse: { a: 'keep', b: 'secondary' },
    secondary: { type: 'arc', data: secondary }, primary: { id: entity.id, type: 'arc', data: primary } };
}

function trimCircle(
  entity: CadSketchCircleEntity, curve: CircleCurve, hits: readonly SupportHit[], pick: CadPoint2,
): SketchTrimPlan | SketchTrimExtendFailure {
  const tolerance = angleTol(curve.radius);
  let angles = dedupeSorted(hits.map((hit) => hit.targetParam), tolerance);
  if (angles.length > 1 && angles[0] + TWO_PI - angles[angles.length - 1] <= tolerance) angles = angles.slice(0, -1);
  if (angles.length < 2) return trimExtendFailure('CIRCLE_NEEDS_TWO_INTERSECTIONS');
  const pickAngle = normalizeAngle(Math.atan2(pick[1] - curve.center[1], pick[0] - curve.center[0]));
  let chosenIndex = -1;
  for (let index = 0; index < angles.length; index++) {
    const start = angles[index];
    const end = index + 1 < angles.length ? angles[index + 1] : angles[0] + TWO_PI;
    if (angleDelta(start, pickAngle) <= end - start) { chosenIndex = index; break; }
  }
  if (chosenIndex < 0) return trimExtendFailure('DEGENERATE');
  const chosenStart = angles[chosenIndex];
  const chosenEnd = chosenIndex + 1 < angles.length ? angles[chosenIndex + 1] : angles[0] + TWO_PI;
  const chosenDelta = chosenEnd - chosenStart;
  const remaining = arcData(curve.center, curve.radius, chosenStart + chosenDelta, TWO_PI - chosenDelta);
  if (!remaining || !(remaining.endAngle - remaining.startAngle > 1e-9)) return trimExtendFailure('DEGENERATE');
  return { ok: true, oldType: 'circle', newType: 'arc', endpointUse: { a: 'drop', b: 'drop' }, secondary: null,
    primary: { id: entity.id, type: 'arc', data: remaining } };
}

export function planSketchTrim(
  entities: readonly CadSketchEntity[],
  targetId: CadSketchEntityId,
  pick: CadPoint2,
): SketchTrimPlan | SketchTrimExtendFailure {
  if (!isFinitePoint(pick)) return trimExtendFailure('INVALID_POINT');
  const entity = entities.find((item) => item.id === targetId);
  if (!entity) return trimExtendFailure('UNKNOWN_ENTITY');
  const target = curveFromEntity(entity);
  if (!target) return trimExtendFailure('DEGENERATE');
  const hits: SupportHit[] = [];
  for (const otherEntity of entities) {
    if (otherEntity.id === targetId) continue;
    const other = curveFromEntity(otherEntity);
    if (!other) continue;
    if (detectOverlap(target, other)) return trimExtendFailure('OVERLAP');
    hits.push(...supportIntersections(target, other));
  }
  if (target.kind === 'line') return trimLine(entity as CadSketchLineEntity, target, hits, pick);
  if (target.kind === 'arc') return trimArc(entity as Extract<CadSketchEntity, { type: 'arc' }>, target, hits, pick);
  return trimCircle(entity as CadSketchCircleEntity, target, hits, pick);
}
