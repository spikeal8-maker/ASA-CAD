import {
  POINT_EPS, TWO_PI, angleTol, containsPoint, lineParamOfPoint, normalizeAngle, pointOnLine,
  type ArcCurve, type CircleCurve, type LineCurve, type SketchCurve, type SupportHit,
} from './SketchCurveGeometry';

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

function circleCirclePoints(a: CircleCurve | ArcCurve, b: CircleCurve | ArcCurve): [number, number][] {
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
  const distanceOf = (point: readonly [number, number]) =>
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
