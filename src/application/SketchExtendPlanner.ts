import type {
  CadPoint2, CadSketchArcData, CadSketchEntity, CadSketchLineEntity,
} from '../contracts/document';
import type { CadSketchEntityId } from '../contracts/ids';
import {
  ANGLE_EPS, MIN_SWEEP, POINT_EPS, TWO_PI, angleDelta, angleTol, arcData,
  arcPickParam, containsPoint, copyPoint, curveFromEntity,
  isFinitePoint, normalizeAngle, projectPointToCurve,
  trimExtendFailure,
  type ArcCurve, type EndpointUse, type LineCurve, type SketchCurve,
  type SketchTrimExtendFailure,
} from './SketchCurveGeometry';
import { detectOverlap, lineCollinearity, supportIntersections } from './SketchCurveIntersections';

export interface SketchExtendPlan {
  ok: true;
  primary: CadSketchEntity;
  endpointUse: { a: EndpointUse; b: EndpointUse };
  oldType: 'line' | 'arc';
  newType: 'line' | 'arc';
}

function collinearExtension(
  target: LineCurve, other: LineCurve, chosen: 'a' | 'b',
): { delta: number } | { overlap: true } | null {
  const collinear = lineCollinearity(target, other);
  if (!collinear) return null;
  const tTol = Math.max(1e-12, POINT_EPS / target.len);
  if (chosen === 'b') {
    if (collinear.hi <= 1 + tTol) return null;
    if (collinear.lo <= 1 + tTol) return { overlap: true };
    return { delta: (collinear.lo - 1) * target.len };
  }
  if (collinear.lo >= -tTol) return null;
  if (collinear.hi >= -tTol) return { overlap: true };
  return { delta: -collinear.hi * target.len };
}

function extendLine(
  entity: CadSketchLineEntity, curve: LineCurve, others: readonly SketchCurve[], pick: CadPoint2,
): SketchExtendPlan | SketchTrimExtendFailure {
  const projected = projectPointToCurve(curve, pick).point;
  const distanceFrom = Math.hypot(projected[0] - curve.from[0], projected[1] - curve.from[1]);
  const distanceTo = Math.hypot(projected[0] - curve.to[0], projected[1] - curve.to[1]);
  const chosen: 'a' | 'b' = distanceFrom <= distanceTo ? 'a' : 'b';
  const origin = chosen === 'a' ? curve.from : curve.to;
  const dirX = chosen === 'a' ? -curve.dx / curve.len : curve.dx / curve.len;
  const dirY = chosen === 'a' ? -curve.dy / curve.len : curve.dy / curve.len;
  let best: number | null = null;
  const consider = (value: number) => {
    if (value > POINT_EPS && (best === null || value < best - POINT_EPS)) best = value;
  };
  for (const other of others) {
    if (other.kind === 'line') {
      const denom = dirX * other.dy - dirY * other.dx;
      if (Math.abs(denom) <= 1e-12 * other.len) {
        const result = collinearExtension(curve, other, chosen);
        if (result && 'overlap' in result) return trimExtendFailure('OVERLAP');
        if (result) consider(result.delta);
        continue;
      }
      const qx = other.from[0] - origin[0], qy = other.from[1] - origin[1];
      const s = (qx * other.dy - qy * other.dx) / denom;
      const u = (qx * dirY - qy * dirX) / denom;
      if (u < -1e-9 || u > 1 + 1e-9) continue;
      const point: CadPoint2 = [origin[0] + s * dirX, origin[1] + s * dirY];
      if (containsPoint(other, point)) consider(s);
      continue;
    }
    const ox = origin[0] - other.center[0], oy = origin[1] - other.center[1];
    const b = 2 * (ox * dirX + oy * dirY);
    const c = ox * ox + oy * oy - other.radius * other.radius;
    const disc = b * b - 4 * c;
    const discTol = 1e-10 * Math.max(other.radius * other.radius, 1e-18);
    if (disc < -discTol) continue;
    const root = Math.sqrt(Math.max(0, disc));
    const roots = disc <= discTol ? [-b / 2] : [(-b - root) / 2, (-b + root) / 2];
    for (const s of roots) {
      if (!(s > POINT_EPS)) continue;
      const point: CadPoint2 = [origin[0] + s * dirX, origin[1] + s * dirY];
      if (containsPoint(other, point)) consider(s);
    }
  }
  if (best === null) return trimExtendFailure('NO_EXTEND_BOUNDARY');
  const point: CadPoint2 = [origin[0] + best * dirX, origin[1] + best * dirY];
  const data = entity.data;
  return { ok: true, oldType: 'line', newType: 'line',
    endpointUse: chosen === 'a' ? { a: 'drop', b: 'keep' } : { a: 'keep', b: 'drop' },
    primary: { id: entity.id, type: 'line', data: chosen === 'a'
      ? { ...data, from: point, to: copyPoint(data.to) }
      : { ...data, from: copyPoint(data.from), to: point } } };
}

function selectedArcData(curve: ArcCurve, chosen: 'a' | 'b', delta: number, sweep: number): CadSketchArcData | null {
  if (chosen === 'b') return arcData(curve.center, curve.radius, curve.start, sweep);
  const start = normalizeAngle(curve.start - delta);
  if (!(sweep > MIN_SWEEP) || !(sweep < TWO_PI - MIN_SWEEP)) return null;
  return { center: copyPoint(curve.center), radius: curve.radius, startAngle: start, endAngle: start + sweep };
}

function extendArc(
  entity: Extract<CadSketchEntity, { type: 'arc' }>, curve: ArcCurve, others: readonly SketchCurve[], pick: CadPoint2,
): SketchExtendPlan | SketchTrimExtendFailure {
  const picked = arcPickParam(curve, pick);
  const chosen: 'a' | 'b' = picked <= curve.sweep - picked ? 'a' : 'b';
  const tolerance = angleTol(curve.radius);
  const maxDelta = TWO_PI - curve.sweep;
  let best: number | null = null;
  const consider = (delta: number) => {
    if (delta > tolerance && delta < maxDelta - tolerance && (best === null || delta < best - ANGLE_EPS)) best = delta;
  };
  for (const other of others) {
    if (other.kind !== 'line' &&
        Math.hypot(other.center[0] - curve.center[0], other.center[1] - curve.center[1]) <= POINT_EPS &&
        Math.abs(other.radius - curve.radius) <= POINT_EPS) {
      if (other.kind === 'circle') return trimExtendFailure('OVERLAP');
      if (chosen === 'b') {
        const toStart = angleDelta(curve.start + curve.sweep, other.start);
        if (toStart <= tolerance) return trimExtendFailure('OVERLAP');
        consider(toStart);
      } else {
        const toEnd = angleDelta(other.start + other.sweep, curve.start);
        if (toEnd <= tolerance) return trimExtendFailure('OVERLAP');
        consider(toEnd);
      }
      continue;
    }
    for (const hit of supportIntersections(curve, other)) {
      const delta = chosen === 'b'
        ? angleDelta(curve.start + curve.sweep, hit.targetParam)
        : angleDelta(hit.targetParam, curve.start);
      consider(delta);
    }
  }
  if (best === null) return trimExtendFailure('NO_EXTEND_BOUNDARY');
  const sweep = curve.sweep + best;
  const next = selectedArcData(curve, chosen, best, sweep);
  if (!next) return trimExtendFailure('DEGENERATE');
  return { ok: true, oldType: 'arc', newType: 'arc',
    endpointUse: chosen === 'a' ? { a: 'drop', b: 'keep' } : { a: 'keep', b: 'drop' },
    primary: { id: entity.id, type: 'arc', data: next } };
}

export function planSketchExtend(
  entities: readonly CadSketchEntity[],
  targetId: CadSketchEntityId,
  pick: CadPoint2,
): SketchExtendPlan | SketchTrimExtendFailure {
  if (!isFinitePoint(pick)) return trimExtendFailure('INVALID_POINT');
  const entity = entities.find((item) => item.id === targetId);
  if (!entity) return trimExtendFailure('UNKNOWN_ENTITY');
  const target = curveFromEntity(entity);
  if (!target) return trimExtendFailure('DEGENERATE');
  if (target.kind === 'circle') return trimExtendFailure('CLOSED_CURVE');
  const others: SketchCurve[] = [];
  for (const otherEntity of entities) {
    if (otherEntity.id === targetId) continue;
    const other = curveFromEntity(otherEntity);
    if (!other) continue;
    if (detectOverlap(target, other)) return trimExtendFailure('OVERLAP');
    others.push(other);
  }
  if (target.kind === 'line') return extendLine(entity as CadSketchLineEntity, target, others, pick);
  return extendArc(entity as Extract<CadSketchEntity, { type: 'arc' }>, target, others, pick);
}
