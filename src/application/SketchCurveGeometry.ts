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

function lineCircleRoots(line: LineCurve, circle: CircleCurve | ArcCurve): number[] {
  const ox = line.from[0] - circle.center[0], oy = line.from[1] - circle.center[1];
  const a = line.len * line.len;
  const b = 2 * (ox * line.dx + oy * line.dy);
  const c = ox * ox + oy * oy - circle.radius * circle.radius;
  const disc = b * b - 4 * a * c;
  const tol = 1e-10 * Math.max(a * circle.radius * circle.radius, 1e-18);
  if (disc < -tol) return [];
  if (disc <= tol) return [-b / (2 * a)];
  const root = Math.sqrt(disc);
  return [(-b - root) / (2 * a), (-b + root) / (2 * a)];
}

function circleCirclePoints(a: CircleCurve | ArcCurve, b: CircleCurve | ArcCurve): CadPoint2[] {
  const dx = b.center[0] - a.center[0], dy = b.center[1] - a.center[1];
  const distance = Math.hypot(dx, dy);
  if (distance <= POINT_EPS) return [];
  if (distance > a.radius + b.radius + POINT_EPS) return [];
  if (distance < Math.abs(a.radius - b.radius) - POINT_EPS) return [];
  const along = (a.radius * a.radius - b.radius * b.radius + distance * distance) / (2 * distance);
  const h2 = a.radius * a.radius - along * along;
  if (h2 < -1e-9 * Math.max(1, a.radius * a.radius)) return [];
  const h = Math.sqrt(Math.max(0, h2));
  const baseX = a.center[0] + along * dx / distance;
  const baseY = a.center[1] + along * dy / distance;
  if (h <= POINT_EPS) return [[baseX, baseY]];
  const px = -dy / distance, py = dx / distance;
  return [[baseX + h * px, baseY + h * py], [baseX - h * px, baseY - h * py]];
}

export function lineCollinearity(target: LineCurve, other: LineCurve): { lo: number; hi: number } | null {
  const distanceOf = (point: CadPoint2) =>
    Math.abs((point[0] - target.from[0]) * target.dy - (point[1] - target.from[1]) * target.dx) / target.len;
  if (distanceOf(other.from) > POINT_EPS || distanceOf(other.to) > POINT_EPS) return null;
  const tA = lineParamOfPoint(target, other.from), tB = lineParamOfPoint(target, other.to);
  return { lo: Math.min(tA, tB), hi: Math.max(tA, tB) };
}

export function detectOverlap(target: SketchCurve, other: SketchCurve): boolean {
  if (target.kind === 'line' && other.kind === 'line') {
    const collinear = lineCollinearity(target, other);
    if (!collinear) return false;
    const overlap = (Math.min(1, collinear.hi) - Math.max(0, collinear.lo)) * target.len;
    return overlap > POINT_EPS;
  }
  if (target.kind === 'line' || other.kind === 'line') return false;
  if (Math.hypot(target.center[0] - other.center[0], target.center[1] - other.center[1]) > POINT_EPS) return false;
  if (Math.abs(target.radius - other.radius) > POINT_EPS) return false;
  if (target.kind === 'circle' || other.kind === 'circle') return true;
  const tol = angleTol(target.radius);
  const start = target.start, end = target.start + target.sweep;
  for (const shift of [-TWO_PI, 0, TWO_PI]) {
    const otherStart = other.start + shift, otherEnd = otherStart + other.sweep;
    if (Math.min(end, otherEnd) - Math.max(start, otherStart) > tol) return true;
  }
  return false;
}

export function supportIntersections(target: SketchCurve, other: SketchCurve): SupportHit[] {
  const hits: SupportHit[] = [];
  if (target.kind === 'line') {
    if (other.kind === 'line') {
      const denom = target.dx * other.dy - target.dy * other.dx;
      if (Math.abs(denom) <= 1e-12 * target.len * other.len) return hits;
      const qx = other.from[0] - target.from[0], qy = other.from[1] - target.from[1];
      const t = (qx * other.dy - qy * other.dx) / denom;
      const u = (qx * target.dy - qy * target.dx) / denom;
      if (u < -1e-9 || u > 1 + 1e-9) return hits;
      const point = pointOnLine(target, t);
      if (containsPoint(other, point)) hits.push({ point, targetParam: t });
      return hits;
    }
    for (const t of lineCircleRoots(target, other)) {
      const point = pointOnLine(target, t);
      if (containsPoint(other, point)) hits.push({ point, targetParam: t });
    }
    return hits;
  }
  if (other.kind === 'line') {
    for (const t of lineCircleRoots(other, target)) {
      const point = pointOnLine(other, t);
      if (!containsPoint(other, point)) continue;
      const theta = normalizeAngle(Math.atan2(point[1] - target.center[1], point[0] - target.center[0]));
      hits.push({ point, targetParam: theta });
    }
    return hits;
  }
  for (const point of circleCirclePoints(target, other)) {
    if (!containsPoint(other, point)) continue;
    const theta = normalizeAngle(Math.atan2(point[1] - target.center[1], point[0] - target.center[0]));
    hits.push({ point, targetParam: theta });
  }
  return hits;
}

export function dedupeSorted(values: readonly number[], tolerance: number): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  const unique: number[] = [];
  for (const value of sorted) {
    if (!unique.length || value - unique[unique.length - 1] > tolerance) unique.push(value);
  }
  return unique;
}

export function chooseInterval(boundaries: readonly number[], domainEnd: number, pick: number): number {
  const clamped = Math.max(0, Math.min(domainEnd, pick));
  let chosen = 0, best = Infinity;
  for (let index = 0; index <= boundaries.length; index++) {
    const lo = index === 0 ? 0 : boundaries[index - 1];
    const hi = index === boundaries.length ? domainEnd : boundaries[index];
    const distance = Math.abs(clamped - (lo + hi) / 2);
    if (distance < best - 1e-15) { best = distance; chosen = index; }
  }
  return chosen;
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
