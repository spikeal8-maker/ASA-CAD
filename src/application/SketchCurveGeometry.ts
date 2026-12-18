import type {
  CadPoint2, CadSketchArcData, CadSketchEntity,
} from '../contracts/document';
import type { CadSketchEntityId } from '../contracts/ids';

export const TWO_PI = Math.PI * 2;
export const POINT_EPS = 1e-7;
export const ANGLE_EPS = 1e-9;
export const MIN_LENGTH = 1e-7;
export const MIN_SWEEP = 1e-9;

export type SketchTrimExtendErrorCode =
  | 'UNKNOWN_ENTITY' | 'INVALID_POINT' | 'DEGENERATE' | 'OVERLAP'
  | 'NO_INTERSECTIONS' | 'CIRCLE_NEEDS_TWO_INTERSECTIONS'
  | 'CLOSED_CURVE' | 'NO_EXTEND_BOUNDARY';

export interface SketchTrimExtendFailure {
  ok: false;
  code: SketchTrimExtendErrorCode;
  message: string;
}

const FAILURE_TEXT: Record<SketchTrimExtendErrorCode, string> = {
  UNKNOWN_ENTITY: 'Элемент эскиза не найден',
  INVALID_POINT: 'Точка указания содержит недопустимые координаты',
  DEGENERATE: 'Элемент эскиза вырожден или результат обрезки недопустим',
  OVERLAP: 'Элементы совпадают или перекрываются — операция неоднозначна',
  NO_INTERSECTIONS: 'Элемент не пересекается с другими элементами эскиза',
  CIRCLE_NEEDS_TWO_INTERSECTIONS: 'Для обрезки окружности нужно не менее двух пересечений',
  CLOSED_CURVE: 'Замкнутую окружность нельзя продлить',
  NO_EXTEND_BOUNDARY: 'Продление не нашло ограничивающего пересечения',
};

export function trimExtendFailure(code: SketchTrimExtendErrorCode): SketchTrimExtendFailure {
  return { ok: false, code, message: FAILURE_TEXT[code] };
}

export type EndpointUse = 'keep' | 'drop' | 'secondary';

export interface LineCurve {
  kind: 'line'; id: CadSketchEntityId; from: CadPoint2; to: CadPoint2;
  dx: number; dy: number; len: number;
}
export interface CircleCurve { kind: 'circle'; id: CadSketchEntityId; center: CadPoint2; radius: number; }
export interface ArcCurve {
  kind: 'arc'; id: CadSketchEntityId; center: CadPoint2; radius: number;
  start: number; sweep: number;
}
export type SketchCurve = LineCurve | CircleCurve | ArcCurve;

export interface SupportHit { point: CadPoint2; targetParam: number; }

export function normalizeAngle(value: number): number {
  const normalized = ((value % TWO_PI) + TWO_PI) % TWO_PI;
  return Object.is(normalized, -0) ? 0 : normalized;
}

export function angleDelta(from: number, to: number): number {
  return normalizeAngle(to - from);
}

export function angleTol(radius: number): number {
  return Math.max(ANGLE_EPS, POINT_EPS / Math.max(radius, MIN_LENGTH));
}

export function isFinitePoint(point: unknown): point is CadPoint2 {
  return Array.isArray(point) && point.length === 2 && Number.isFinite(point[0]) && Number.isFinite(point[1]);
}

export function copyPoint(point: CadPoint2): CadPoint2 {
  return [point[0], point[1]];
}

export function curveFromEntity(entity: CadSketchEntity): SketchCurve | null {
  if (entity.type === 'line') {
    const { from, to } = entity.data;
    if (!isFinitePoint(from) || !isFinitePoint(to)) return null;
    const dx = to[0] - from[0], dy = to[1] - from[1];
    const len = Math.hypot(dx, dy);
    if (!(len > MIN_LENGTH)) return null;
    return { kind: 'line', id: entity.id, from, to, dx, dy, len };
  }
  if (entity.type === 'circle') {
    const radius = entity.data.diameter / 2;
    if (!isFinitePoint(entity.data.center) || !Number.isFinite(radius) || !(radius > MIN_LENGTH)) return null;
    return { kind: 'circle', id: entity.id, center: entity.data.center, radius };
  }
  const { center, radius, startAngle, endAngle } = entity.data;
  const sweep = endAngle - startAngle;
  if (!isFinitePoint(center) || !Number.isFinite(radius) || !Number.isFinite(sweep)) return null;
  if (!(radius > MIN_LENGTH) || !(sweep > MIN_SWEEP) || !(sweep < TWO_PI - MIN_SWEEP)) return null;
  return { kind: 'arc', id: entity.id, center, radius, start: startAngle, sweep };
}

export function pointOnLine(curve: LineCurve, t: number): CadPoint2 {
  return [curve.from[0] + t * curve.dx, curve.from[1] + t * curve.dy];
}

export function pointOnCircle(center: CadPoint2, radius: number, angle: number): CadPoint2 {
  return [center[0] + radius * Math.cos(angle), center[1] + radius * Math.sin(angle)];
}

export function lineParamOfPoint(curve: LineCurve, point: CadPoint2): number {
  return ((point[0] - curve.from[0]) * curve.dx + (point[1] - curve.from[1]) * curve.dy) / (curve.len * curve.len);
}

function arcParam(curve: ArcCurve, point: CadPoint2): number | null {
  const theta = Math.atan2(point[1] - curve.center[1], point[0] - curve.center[0]);
  const delta = angleDelta(curve.start, theta);
  const tol = angleTol(curve.radius);
  if (delta > TWO_PI - tol) return 0;
  if (delta <= curve.sweep + tol) return Math.min(curve.sweep, delta);
  return null;
}

export function containsPoint(curve: SketchCurve, point: CadPoint2): boolean {
  if (curve.kind === 'line') {
    const t = Math.max(0, Math.min(1, lineParamOfPoint(curve, point)));
    const closest = pointOnLine(curve, t);
    return Math.hypot(point[0] - closest[0], point[1] - closest[1]) <= POINT_EPS;
  }
  const distance = Math.hypot(point[0] - curve.center[0], point[1] - curve.center[1]);
  if (Math.abs(distance - curve.radius) > POINT_EPS) return false;
  if (curve.kind === 'circle') return true;
  return arcParam(curve, point) !== null;
}

export function dedupeSorted(values: readonly number[], tolerance: number): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  const unique: number[] = [];
  for (const value of sorted) {
    if (!unique.length || value - unique[unique.length - 1] > tolerance) unique.push(value);
  }
  return unique;
}

/** Returns the interval index containing `pick`; boundaries are sorted interior cut positions. */
export function chooseInterval(boundaries: readonly number[], domainEnd: number, pick: number): number {
  const clamped = Math.max(0, Math.min(domainEnd, pick));
  for (let index = 0; index < boundaries.length; index++) {
    if (clamped < boundaries[index]) return index;
  }
  return boundaries.length;
}

export function arcPickParam(curve: ArcCurve, pick: CadPoint2): number {
  const theta = Math.atan2(pick[1] - curve.center[1], pick[0] - curve.center[0]);
  const delta = angleDelta(curve.start, theta);
  if (delta <= curve.sweep) return delta;
  return delta - curve.sweep < TWO_PI - delta ? curve.sweep : 0;
}

export function arcData(center: CadPoint2, radius: number, start: number, sweep: number): CadSketchArcData | null {
  if (!(sweep > MIN_SWEEP) || !(sweep < TWO_PI - MIN_SWEEP)) return null;
  const startAngle = normalizeAngle(start);
  return { center: copyPoint(center), radius, startAngle, endAngle: startAngle + sweep };
}

export interface SketchEntityProjection { point: CadPoint2; distance: number; }

export function projectPointToCurve(curve: SketchCurve, point: CadPoint2): SketchEntityProjection {
  if (curve.kind === 'line') {
    const t = Math.max(0, Math.min(1, lineParamOfPoint(curve, point)));
    const projected = pointOnLine(curve, t);
    return { point: projected, distance: Math.hypot(point[0] - projected[0], point[1] - projected[1]) };
  }
  const dx = point[0] - curve.center[0], dy = point[1] - curve.center[1];
  const distance = Math.hypot(dx, dy);
  const theta = distance > 0 ? Math.atan2(dy, dx) : 0;
  if (curve.kind === 'circle') {
    return { point: pointOnCircle(curve.center, curve.radius, theta),
      distance: Math.abs(distance - curve.radius) };
  }
  const delta = angleDelta(curve.start, theta);
  if (delta <= curve.sweep + angleTol(curve.radius)) {
    const clamped = Math.min(curve.sweep, delta);
    const projected = pointOnCircle(curve.center, curve.radius, curve.start + clamped);
    return { point: projected, distance: Math.abs(distance - curve.radius) };
  }
  const startPoint = pointOnCircle(curve.center, curve.radius, curve.start);
  const endPoint = pointOnCircle(curve.center, curve.radius, curve.start + curve.sweep);
  const startDistance = Math.hypot(point[0] - startPoint[0], point[1] - startPoint[1]);
  const endDistance = Math.hypot(point[0] - endPoint[0], point[1] - endPoint[1]);
  return startDistance <= endDistance
    ? { point: startPoint, distance: startDistance }
    : { point: endPoint, distance: endDistance };
}

export function projectPointToSketchEntity(entity: CadSketchEntity, point: CadPoint2): SketchEntityProjection | null {
  if (!isFinitePoint(point)) return null;
  const curve = curveFromEntity(entity);
  return curve ? projectPointToCurve(curve, point) : null;
}

export function nearestSketchEntity(
  entities: readonly CadSketchEntity[],
  point: CadPoint2,
  maxDistance: number,
): { entity: CadSketchEntity; point: CadPoint2; distance: number } | null {
  if (!isFinitePoint(point) || !(maxDistance >= 0)) return null;
  let best: { entity: CadSketchEntity; point: CadPoint2; distance: number } | null = null;
  for (const entity of entities) {
    const projection = projectPointToSketchEntity(entity, point);
    if (!projection || projection.distance > maxDistance) continue;
    if (!best || projection.distance < best.distance) {
      best = { entity, point: projection.point, distance: projection.distance };
    }
  }
  return best;
}
