import type {
  CadPoint2,
  CadSketchArcData,
  CadSketchEntity,
  CadSketchLineData,
} from '../contracts/document';
import type { CadSketchEntityId } from '../contracts/ids';
import {
  MIN_LENGTH,
  TWO_PI,
  angleTol,
  arcData,
  isFinitePoint,
  normalizeAngle,
  pointOnCircle,
  type EndpointUse,
} from './SketchCurveGeometry';

export type SketchFilletErrorCode =
  | 'RADIUS'
  | 'TYPE'
  | 'SAME_ENTITY'
  | 'DEGENERATE'
  | 'PARALLEL'
  | 'NON_ADJACENT'
  | 'RADIUS_TOO_LARGE'
  | 'NONFINITE';

export interface SketchFilletPlannedLine {
  entityId: CadSketchEntityId;
  data: CadSketchLineData;
  endpointUse: { a: EndpointUse; b: EndpointUse };
}

export interface SketchFilletGeometry {
  arc: CadSketchArcData;
  lines: [SketchFilletPlannedLine, SketchFilletPlannedLine];
  corner: CadPoint2;
  center: CadPoint2;
  tangentPoints: [CadPoint2, CadPoint2];
}

export type SketchFilletResult =
  | { ok: true; geometry: SketchFilletGeometry }
  | { ok: false; code: SketchFilletErrorCode; message: string };

const MESSAGES: Record<SketchFilletErrorCode, string> = {
  RADIUS: 'Радиус скругления должен быть положительным конечным числом',
  TYPE: 'Скругление поддерживает только два отрезка',
  SAME_ENTITY: 'Выберите два разных отрезка',
  DEGENERATE: 'Один из отрезков вырожден',
  PARALLEL: 'Параллельные отрезки не образуют угол — скругление невозможно',
  NON_ADJACENT: 'Отрезки не соприкасаются и не пересекаются — скругление невозможно',
  RADIUS_TOO_LARGE: 'Радиус скругления слишком велик для длины отрезка',
  NONFINITE: 'Результат скругления содержит недопустимые координаты',
};

function fail(code: SketchFilletErrorCode): SketchFilletResult {
  return { ok: false, code, message: MESSAGES[code] };
}

function copyPoint(point: CadPoint2): CadPoint2 {
  return [point[0], point[1]];
}

function finitePoint(point: CadPoint2): boolean {
  return Number.isFinite(point[0]) && Number.isFinite(point[1]);
}

function distance(a: CadPoint2, b: CadPoint2): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

function lineDataCopy(data: CadSketchLineData, from: CadPoint2, to: CadPoint2): CadSketchLineData {
  const next: CadSketchLineData = { from: copyPoint(from), to: copyPoint(to) };
  if (data.role !== undefined) next.role = data.role;
  if (data.construction !== undefined) next.construction = data.construction;
  return next;
}

/**
 * Pure tangent fillet between two sketch lines. Supporting lines are intersected
 * (extending them when the corner lies outside a segment), each line keeps the
 * endpoint farther from the corner and is trimmed to its tangent point, and a
 * real non-construction arc joins the two tangent points. Input orientation,
 * role and construction metadata of the lines are preserved.
 */
export function buildSketchFillet(
  a: Readonly<CadSketchEntity>,
  b: Readonly<CadSketchEntity>,
  radius: number,
): SketchFilletResult {
  if (!Number.isFinite(radius) || !(radius > 0)) return fail('RADIUS');
  if (a.type !== 'line' || b.type !== 'line') return fail('TYPE');
  if (a.id === b.id) return fail('SAME_ENTITY');
  for (const line of [a, b]) {
    if (!isFinitePoint(line.data.from) || !isFinitePoint(line.data.to)) return fail('NONFINITE');
    if (!(distance(line.data.from, line.data.to) > MIN_LENGTH)) return fail('DEGENERATE');
  }

  const a0 = a.data.from, a1 = a.data.to, b0 = b.data.from, b1 = b.data.to;
  const uax = a1[0] - a0[0], uay = a1[1] - a0[1];
  const ubx = b1[0] - b0[0], uby = b1[1] - b0[1];
  const lenA = Math.hypot(uax, uay), lenB = Math.hypot(ubx, uby);
  const denom = uax * uby - uay * ubx;
  if (!Number.isFinite(denom) || Math.abs(denom) <= 1e-9 * lenA * lenB) return fail('PARALLEL');

  const wx = b0[0] - a0[0], wy = b0[1] - a0[1];
  const s = (wx * uby - wy * ubx) / denom;
  const t = (wx * uay - wy * uax) / denom;
  const corner: CadPoint2 = [a0[0] + uax * s, a0[1] + uay * s];
  if (!finitePoint(corner)) return fail('NONFINITE');
  // The corner must lie on both segments (shared endpoint, crossing or touching);
  // disjoint segments are rejected explicitly instead of extending unrelated lines.
  const segTol = 1e-6;
  if (s < -segTol / lenA || s > 1 + segTol / lenA ||
      t < -segTol / lenB || t > 1 + segTol / lenB) {
    return fail('NON_ADJACENT');
  }

  const farA: 'a' | 'b' = distance(a1, corner) >= distance(a0, corner) ? 'b' : 'a';
  const farB: 'a' | 'b' = distance(b1, corner) >= distance(b0, corner) ? 'b' : 'a';
  const nearA: 'a' | 'b' = farA === 'a' ? 'b' : 'a';
  const nearB: 'a' | 'b' = farB === 'a' ? 'b' : 'a';
  const farPointA = farA === 'a' ? a0 : a1;
  const farPointB = farB === 'a' ? b0 : b1;
  const farDistA = distance(farPointA, corner);
  const farDistB = distance(farPointB, corner);
  if (!(farDistA > MIN_LENGTH) || !(farDistB > MIN_LENGTH)) return fail('DEGENERATE');

  const e1x = (farPointA[0] - corner[0]) / farDistA, e1y = (farPointA[1] - corner[1]) / farDistA;
  const e2x = (farPointB[0] - corner[0]) / farDistB, e2y = (farPointB[1] - corner[1]) / farDistB;
  const dot = Math.max(-1, Math.min(1, e1x * e2x + e1y * e2y));
  const theta = Math.acos(dot);
  if (!(theta > 1e-7) || !(theta < Math.PI - 1e-7)) return fail('PARALLEL');
  const sinHalf = Math.sin(theta / 2), cosHalf = Math.cos(theta / 2);
  if (!(sinHalf > 1e-9) || !(cosHalf > 1e-9)) return fail('PARALLEL');

  const tangentDistance = (radius * cosHalf) / sinHalf;
  if (!Number.isFinite(tangentDistance) || !(tangentDistance > 0)) return fail('NONFINITE');
  if (!(farDistA - tangentDistance > MIN_LENGTH) || !(farDistB - tangentDistance > MIN_LENGTH)) {
    return fail('RADIUS_TOO_LARGE');
  }

  const bisX = e1x + e2x, bisY = e1y + e2y;
  const bisLength = Math.hypot(bisX, bisY);
  if (!(bisLength > 1e-9) || !Number.isFinite(bisLength)) return fail('PARALLEL');
  const centerOffset = radius / sinHalf;
  if (!Number.isFinite(centerOffset)) return fail('NONFINITE');
  const center: CadPoint2 = [
    corner[0] + (bisX / bisLength) * centerOffset,
    corner[1] + (bisY / bisLength) * centerOffset,
  ];
  if (!finitePoint(center)) return fail('NONFINITE');

  const rawT1: CadPoint2 = [
    corner[0] + e1x * tangentDistance,
    corner[1] + e1y * tangentDistance,
  ];
  const rawT2: CadPoint2 = [
    corner[0] + e2x * tangentDistance,
    corner[1] + e2y * tangentDistance,
  ];
  const a1raw = Math.atan2(rawT1[1] - center[1], rawT1[0] - center[0]);
  const a2raw = Math.atan2(rawT2[1] - center[1], rawT2[0] - center[0]);
  const sweep = Math.PI - theta;
  const ccw12 = normalizeAngle(a2raw - a1raw);
  const ccw21 = TWO_PI - ccw12;
  const useForward = Math.abs(ccw12 - sweep) <= Math.abs(ccw21 - sweep);
  const start = useForward ? a1raw : a2raw;
  const arcSweep = useForward ? ccw12 : ccw21;
  if (!(arcSweep > 1e-9) || Math.abs(arcSweep - sweep) > Math.max(angleTol(radius), 1e-6)) {
    return fail('DEGENERATE');
  }
  const arc = arcData(center, radius, start, arcSweep);
  if (!arc) return fail('DEGENERATE');
  const arcStart = pointOnCircle(center, radius, arc.startAngle);
  const arcEnd = pointOnCircle(center, radius, arc.endAngle);
  if (!finitePoint(arcStart) || !finitePoint(arcEnd) || !Number.isFinite(arc.startAngle) ||
      !Number.isFinite(arc.endAngle) || !Number.isFinite(arc.radius)) {
    return fail('NONFINITE');
  }
  const forwardMatch = distance(arcStart, rawT1) <= distance(arcStart, rawT2);
  const tangentA = forwardMatch ? arcStart : arcEnd;
  const tangentB = forwardMatch ? arcEnd : arcStart;
  if (!finitePoint(tangentA) || !finitePoint(tangentB)) return fail('NONFINITE');

  const newAFrom: CadPoint2 = nearA === 'a' ? tangentA : farPointA;
  const newATo: CadPoint2 = nearA === 'a' ? farPointA : tangentA;
  const newBFrom: CadPoint2 = nearB === 'a' ? tangentB : farPointB;
  const newBTo: CadPoint2 = nearB === 'a' ? farPointB : tangentB;
  if (!(distance(newAFrom, newATo) > MIN_LENGTH) || !(distance(newBFrom, newBTo) > MIN_LENGTH)) {
    return fail('RADIUS_TOO_LARGE');
  }

  const plannedA: SketchFilletPlannedLine = {
    entityId: a.id,
    data: lineDataCopy(a.data, newAFrom, newATo),
    endpointUse: nearA === 'a' ? { a: 'drop', b: 'keep' } : { a: 'keep', b: 'drop' },
  };
  const plannedB: SketchFilletPlannedLine = {
    entityId: b.id,
    data: lineDataCopy(b.data, newBFrom, newBTo),
    endpointUse: nearB === 'a' ? { a: 'drop', b: 'keep' } : { a: 'keep', b: 'drop' },
  };
  return {
    ok: true,
    geometry: {
      arc,
      lines: [plannedA, plannedB],
      corner: copyPoint(corner),
      center: copyPoint(center),
      tangentPoints: [copyPoint(tangentA), copyPoint(tangentB)],
    },
  };
}
