import type { CadSketchOffsetSide } from '../contracts/commands';
import type {
  CadPoint2,
  CadSketchArcData,
  CadSketchCircleData,
  CadSketchEntity,
  CadSketchLineData,
} from '../contracts/document';
import type { CadSketchEntityId } from '../contracts/ids';

export type SketchOffsetErrorCode =
  | 'DISTANCE'
  | 'TYPE'
  | 'SIDE'
  | 'COLLAPSE'
  | 'DEGENERATE'
  | 'NONFINITE';

export type SketchOffsetGeometry =
  | { type: 'line'; data: CadSketchLineData }
  | { type: 'circle'; data: CadSketchCircleData }
  | { type: 'arc'; data: CadSketchArcData };

export type SketchOffsetResult =
  | { ok: true; geometry: SketchOffsetGeometry }
  | { ok: false; code: SketchOffsetErrorCode; message: string };

const EPSILON = 1e-9;

/**
 * Pure offset geometry shared by the core command and its transient UI preview.
 * Line offsets use the standard left normal (-dy, dx); right is its opposite.
 * Circle and arc offsets stay concentric while preserving center and arc sweep.
 */
export function buildSketchOffset(
  source: Readonly<CadSketchEntity>,
  distance: number,
  side?: CadSketchOffsetSide,
): SketchOffsetResult {
  if (!Number.isFinite(distance) || !(distance > 0)) {
    return fail('DISTANCE', 'Offset distance must be positive finite');
  }
  switch (source.type) {
    case 'line': {
      const resolved = side ?? 'left';
      if (resolved !== 'left' && resolved !== 'right') {
        return fail('SIDE', 'Line offset side must be left or right');
      }
      return offsetLine(source.data, distance, resolved);
    }
    case 'circle': {
      const resolved = side ?? 'outside';
      if (resolved !== 'inside' && resolved !== 'outside') {
        return fail('SIDE', 'Circle offset side must be inside or outside');
      }
      return offsetCircle(source.data, distance, resolved);
    }
    case 'arc': {
      const resolved = side ?? 'outside';
      if (resolved !== 'inside' && resolved !== 'outside') {
        return fail('SIDE', 'Arc offset side must be inside or outside');
      }
      return offsetArc(source.data, distance, resolved);
    }
    default:
      return fail('TYPE', `Offset supports only line, circle and arc entities, got ${String((source as { type?: unknown }).type)}`);
  }
}

/** Materialize a validated offset geometry as an ordinary persisted entity with a fresh ID. */
export function sketchOffsetEntity(geometry: SketchOffsetGeometry, id: CadSketchEntityId): CadSketchEntity {
  switch (geometry.type) {
    case 'line':
      return { id, type: 'line', data: geometry.data };
    case 'circle':
      return { id, type: 'circle', data: geometry.data };
    case 'arc':
      return { id, type: 'arc', data: geometry.data };
  }
}

function offsetLine(data: CadSketchLineData, distance: number, side: 'left' | 'right'): SketchOffsetResult {
  const from = copyPoint(data.from);
  const to = copyPoint(data.to);
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const length = Math.hypot(dx, dy);
  if (!(length > EPSILON)) return fail('DEGENERATE', 'Cannot offset a zero-length line');
  const sign = side === 'left' ? 1 : -1;
  const ox = (-dy / length) * distance * sign;
  const oy = (dx / length) * distance * sign;
  const shiftedFrom: CadPoint2 = [from[0] + ox, from[1] + oy];
  const shiftedTo: CadPoint2 = [to[0] + ox, to[1] + oy];
  if (!finitePoint(shiftedFrom) || !finitePoint(shiftedTo)) {
    return fail('NONFINITE', 'Offset result is not finite');
  }
  const next: CadSketchLineData = { from: shiftedFrom, to: shiftedTo };
  if (data.construction !== undefined) next.construction = data.construction;
  return { ok: true, geometry: { type: 'line', data: next } };
}

function offsetCircle(data: CadSketchCircleData, distance: number, side: 'inside' | 'outside'): SketchOffsetResult {
  const radius = data.diameter / 2;
  if (!Number.isFinite(radius) || !(radius > 0)) {
    return fail('DEGENERATE', 'Circle radius must be positive');
  }
  const nextRadius = side === 'outside' ? radius + distance : radius - distance;
  if (!Number.isFinite(nextRadius)) return fail('NONFINITE', 'Offset result is not finite');
  if (!(nextRadius > 0)) return fail('COLLAPSE', 'Offset inside distance must keep circle radius positive');
  const center = copyPoint(data.center);
  const diameter = nextRadius * 2;
  if (!finitePoint(center) || !Number.isFinite(diameter)) return fail('NONFINITE', 'Offset result is not finite');
  return { ok: true, geometry: { type: 'circle', data: { center, diameter } } };
}

function offsetArc(data: CadSketchArcData, distance: number, side: 'inside' | 'outside'): SketchOffsetResult {
  if (!Number.isFinite(data.radius) || !(data.radius > 0)) {
    return fail('DEGENERATE', 'Arc radius must be positive');
  }
  const nextRadius = side === 'outside' ? data.radius + distance : data.radius - distance;
  if (!Number.isFinite(nextRadius)) return fail('NONFINITE', 'Offset result is not finite');
  if (!(nextRadius > 0)) return fail('COLLAPSE', 'Offset inside distance must keep arc radius positive');
  const center = copyPoint(data.center);
  if (!finitePoint(center)) return fail('NONFINITE', 'Offset result is not finite');
  return {
    ok: true,
    geometry: {
      type: 'arc',
      data: {
        center,
        radius: nextRadius,
        startAngle: data.startAngle,
        endAngle: data.endAngle,
      },
    },
  };
}

function copyPoint(point: CadPoint2): CadPoint2 {
  return [point[0], point[1]];
}

function finitePoint(point: CadPoint2): boolean {
  return Number.isFinite(point[0]) && Number.isFinite(point[1]);
}

function fail(code: SketchOffsetErrorCode, message: string): SketchOffsetResult {
  return { ok: false, code, message };
}
