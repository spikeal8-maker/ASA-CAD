import type { CadPoint2, CadSketchEntity } from '../contracts/document';

const EPS = 1e-9;

export type SketchMeasureCurve =
  | { kind: 'line'; a: CadPoint2; b: CadPoint2 }
  | { kind: 'circle'; c: CadPoint2; r: number }
  | { kind: 'arc'; c: CadPoint2; r: number; start: number; end: number };

export function toMeasureCurve(entity: CadSketchEntity): SketchMeasureCurve {
  if (entity.type === 'line') {
    return { kind: 'line', a: entity.data.from, b: entity.data.to };
  }
  if (entity.type === 'circle') {
    return { kind: 'circle', c: entity.data.center, r: entity.data.diameter / 2 };
  }
  return {
    kind: 'arc',
    c: entity.data.center,
    r: entity.data.radius,
    start: entity.data.startAngle,
    end: entity.data.endAngle,
  };
}

export function lineAngleDegrees(a: CadSketchEntity, b: CadSketchEntity): number | undefined {
  if (a.type !== 'line' || b.type !== 'line') return undefined;
  const values = [
    a.data.from[0], a.data.from[1], a.data.to[0], a.data.to[1],
    b.data.from[0], b.data.from[1], b.data.to[0], b.data.to[1],
  ];
  if (!values.every(Number.isFinite)) return undefined;
  const ux = a.data.to[0] - a.data.from[0], uy = a.data.to[1] - a.data.from[1];
  const vx = b.data.to[0] - b.data.from[0], vy = b.data.to[1] - b.data.from[1];
  const lengths = Math.hypot(ux, uy) * Math.hypot(vx, vy);
  if (!(lengths > EPS) || !Number.isFinite(lengths)) return undefined;
  const cosine = Math.min(1, Math.max(0, Math.abs((ux * vx + uy * vy) / lengths)));
  const angle = Math.acos(cosine) * 180 / Math.PI;
  return Number.isFinite(angle) ? angle : undefined;
}

export function curveDistance(a: SketchMeasureCurve, b: SketchMeasureCurve): number {
  if (curvesIntersect(a, b)) return 0;
  const candidates: number[] = [];
  for (const point of endpoints(a)) candidates.push(pointCurveDistance(point, b));
  for (const point of endpoints(b)) candidates.push(pointCurveDistance(point, a));
  // Segment against circle/arc: the interior optimum lies on the normal through
  // the center (the foot of the center on the segment).
  for (const [line, round] of [[a, b], [b, a]] as Array<[SketchMeasureCurve, SketchMeasureCurve]>) {
    if (line.kind !== 'line') continue;
    if (round.kind !== 'circle' && round.kind !== 'arc') continue;
    const foot = closestOnSegment(round.c, line.a, line.b);
    candidates.push(pointCurveDistance(foot, round));
  }
  // Circle/arc against circle/arc: interior optima lie on the line of centers.
  for (const [one, other] of [[a, b], [b, a]] as Array<[SketchMeasureCurve, SketchMeasureCurve]>) {
    if (one.kind !== 'circle' && one.kind !== 'arc') continue;
    if (other.kind !== 'circle' && other.kind !== 'arc') continue;
    const angle = Math.atan2(other.c[1] - one.c[1], other.c[0] - one.c[0]);
    for (const candidateAngle of [angle, angle + Math.PI]) {
      if (!curveAcceptsAngle(one, candidateAngle)) continue;
      const point = polar(one.c, one.r, candidateAngle);
      candidates.push(pointCurveDistance(point, other));
    }
  }
  return candidates.length ? Math.max(0, Math.min(...candidates)) : 0;
}

function endpoints(curve: SketchMeasureCurve): CadPoint2[] {
  if (curve.kind === 'line') return [curve.a, curve.b];
  if (curve.kind === 'arc') return [polar(curve.c, curve.r, curve.start), polar(curve.c, curve.r, curve.end)];
  return [];
}

function pointCurveDistance(point: CadPoint2, curve: SketchMeasureCurve): number {
  if (curve.kind === 'line') return pointSegmentDistance(point, curve.a, curve.b);
  const radial = distance(point, curve.c);
  if (curve.kind === 'circle') return Math.abs(radial - curve.r);
  const angle = Math.atan2(point[1] - curve.c[1], point[0] - curve.c[0]);
  if (curveAcceptsAngle(curve, angle)) return Math.abs(radial - curve.r);
  return Math.min(
    distance(point, polar(curve.c, curve.r, curve.start)),
    distance(point, polar(curve.c, curve.r, curve.end)),
  );
}

function curvesIntersect(a: SketchMeasureCurve, b: SketchMeasureCurve): boolean {
  if (a.kind === 'line' && b.kind === 'line') return segmentsIntersect(a.a, a.b, b.a, b.b);
  if (a.kind === 'line') return lineRoundIntersect(a, b as Exclude<SketchMeasureCurve, { kind: 'line' }>);
  if (b.kind === 'line') return lineRoundIntersect(b, a);
  if (a.kind === 'circle' && b.kind === 'circle') {
    const d = distance(a.c, b.c);
    return d <= a.r + b.r + 1e-7 && d >= Math.abs(a.r - b.r) - 1e-7;
  }
  return roundRoundIntersect(a, b);
}

function lineRoundIntersect(
  line: Extract<SketchMeasureCurve, { kind: 'line' }>,
  round: Exclude<SketchMeasureCurve, { kind: 'line' }>,
): boolean {
  const dx = line.b[0] - line.a[0], dy = line.b[1] - line.a[1];
  const fx = line.a[0] - round.c[0], fy = line.a[1] - round.c[1];
  const qa = dx * dx + dy * dy;
  if (!(qa > EPS)) return pointCurveDistance(line.a, round) <= 1e-7;
  const qb = 2 * (fx * dx + fy * dy);
  const qc = fx * fx + fy * fy - round.r * round.r;
  const discriminant = qb * qb - 4 * qa * qc;
  if (discriminant < -1e-9) return false;
  const root = Math.sqrt(Math.max(0, discriminant));
  const roots = [(-qb - root) / (2 * qa), (-qb + root) / (2 * qa)];
  for (const t of roots) {
    if (t < -1e-9 || t > 1 + 1e-9) continue;
    const point: CadPoint2 = [line.a[0] + t * dx, line.a[1] + t * dy];
    if (round.kind === 'circle') return true;
    if (curveAcceptsAngle(round, Math.atan2(point[1] - round.c[1], point[0] - round.c[0]))) return true;
  }
  return false;
}

function roundRoundIntersect(
  a: Extract<SketchMeasureCurve, { kind: 'circle' | 'arc' }>,
  b: Extract<SketchMeasureCurve, { kind: 'circle' | 'arc' }>,
): boolean {
  const d = distance(a.c, b.c);
  if (d > a.r + b.r + 1e-7 || d < Math.abs(a.r - b.r) - 1e-7) return false;
  if (d < 1e-7) {
    if (Math.abs(a.r - b.r) > 1e-7) return false;
    if (a.kind === 'circle' || b.kind === 'circle') return true;
    return curveAcceptsAngle(a, b.start) || curveAcceptsAngle(a, b.end)
      || curveAcceptsAngle(b, a.start) || curveAcceptsAngle(b, a.end);
  }
  const along = (a.r * a.r - b.r * b.r + d * d) / (2 * d);
  const heightSquared = a.r * a.r - along * along;
  const h = Math.sqrt(Math.max(0, heightSquared));
  const ux = (b.c[0] - a.c[0]) / d, uy = (b.c[1] - a.c[1]) / d;
  const base: CadPoint2 = [a.c[0] + along * ux, a.c[1] + along * uy];
  const points: CadPoint2[] = h < 1e-7
    ? [base]
    : [[base[0] - uy * h, base[1] + ux * h], [base[0] + uy * h, base[1] - ux * h]];
  return points.some((point) => {
    const angleA = Math.atan2(point[1] - a.c[1], point[0] - a.c[0]);
    const angleB = Math.atan2(point[1] - b.c[1], point[0] - b.c[0]);
    return curveAcceptsAngle(a, angleA) && curveAcceptsAngle(b, angleB);
  });
}

function curveAcceptsAngle(curve: SketchMeasureCurve, angle: number): boolean {
  if (curve.kind === 'circle') return true;
  if (curve.kind !== 'arc') return false;
  const tau = Math.PI * 2;
  const sweep = curve.end - curve.start;
  if (sweep >= tau - 1e-9) return true;
  const delta = ((angle - curve.start) % tau + tau) % tau;
  return delta <= sweep + 1e-7 || tau - delta <= 1e-7;
}

function segmentsIntersect(a: CadPoint2, b: CadPoint2, c: CadPoint2, d: CadPoint2): boolean {
  const orient = (p: CadPoint2, q: CadPoint2, r: CadPoint2) =>
    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const o1 = orient(a, b, c), o2 = orient(a, b, d), o3 = orient(c, d, a), o4 = orient(c, d, b);
  const eps = 1e-9;
  const sign = (value: number) => (value > eps ? 1 : value < -eps ? -1 : 0);
  const s1 = sign(o1), s2 = sign(o2), s3 = sign(o3), s4 = sign(o4);
  if (s1 !== s2 && s3 !== s4 && s1 !== 0 && s2 !== 0 && s3 !== 0 && s4 !== 0) return true;
  const onSegment = (p: CadPoint2, q: CadPoint2, r: CadPoint2) =>
    Math.abs(orient(p, q, r)) <= eps
    && r[0] >= Math.min(p[0], q[0]) - eps && r[0] <= Math.max(p[0], q[0]) + eps
    && r[1] >= Math.min(p[1], q[1]) - eps && r[1] <= Math.max(p[1], q[1]) + eps;
  return (s1 === 0 && onSegment(a, b, c))
    || (s2 === 0 && onSegment(a, b, d))
    || (s3 === 0 && onSegment(c, d, a))
    || (s4 === 0 && onSegment(c, d, b));
}

function pointSegmentDistance(point: CadPoint2, a: CadPoint2, b: CadPoint2): number {
  return distance(point, closestOnSegment(point, a, b));
}

function closestOnSegment(point: CadPoint2, a: CadPoint2, b: CadPoint2): CadPoint2 {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const denom = dx * dx + dy * dy;
  if (!(denom > EPS)) return [a[0], a[1]];
  const t = Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / denom));
  return [a[0] + t * dx, a[1] + t * dy];
}

export function polar(center: CadPoint2, radius: number, angle: number): CadPoint2 {
  return [center[0] + radius * Math.cos(angle), center[1] + radius * Math.sin(angle)];
}

export function distance(a: CadPoint2, b: CadPoint2): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}
