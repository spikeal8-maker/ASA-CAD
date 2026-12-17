/** Explicit hole-entry modifier persisted on feature.cutExtrude intent. */
export const HOLE_COUNTERSINK_MIN_ANGLE = 30;
export const HOLE_COUNTERSINK_MAX_ANGLE = 170;

export interface CadHoleCounterbore {
  kind: 'counterbore';
  diameter: number;
  depth: number;
}

export interface CadHoleCountersink {
  kind: 'countersink';
  diameter: number;
  angle: number;
}

export type CadHoleModifier = CadHoleCounterbore | CadHoleCountersink;

const positive = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

/** Axial depth of the modifier from the entry face (cone depth for countersink). */
export function holeModifierDepth(hole: CadHoleModifier, holeDiameter: number): number {
  if (hole.kind === 'counterbore') return hole.depth;
  return (hole.diameter - holeDiameter) / 2 / Math.tan((hole.angle * Math.PI) / 360);
}

/** Validates and normalizes the optional hole modifier before it enters intent/runtime. */
export function validateHoleModifier(
  hole: unknown,
  holeDiameter?: number,
  blindDistance?: number,
): CadHoleModifier {
  if (!hole || typeof hole !== 'object' || Array.isArray(hole)) {
    throw new Error('Проверьте параметры фасонного отверстия.');
  }
  const candidate = hole as Record<string, unknown>;
  if (candidate.kind === 'counterbore') {
    const { diameter, depth } = candidate;
    if (!positive(diameter)) throw new Error('Диаметр цековки должен быть больше 0.');
    if (holeDiameter !== undefined && diameter <= holeDiameter + 1e-6) {
      throw new Error('Диаметр цековки должен быть больше диаметра отверстия.');
    }
    if (!positive(depth)) throw new Error('Глубина цековки должна быть больше 0.');
    if (blindDistance !== undefined && depth >= blindDistance - 1e-6) {
      throw new Error('Глубина цековки должна быть меньше глубины отверстия.');
    }
    return { kind: 'counterbore', diameter, depth };
  }
  if (candidate.kind === 'countersink') {
    const { diameter, angle } = candidate;
    if (!positive(diameter)) throw new Error('Диаметр зенковки должен быть больше 0.');
    if (holeDiameter !== undefined && diameter <= holeDiameter + 1e-6) {
      throw new Error('Диаметр зенковки должен быть больше диаметра отверстия.');
    }
    if (typeof angle !== 'number' || !Number.isFinite(angle)
      || angle < HOLE_COUNTERSINK_MIN_ANGLE || angle > HOLE_COUNTERSINK_MAX_ANGLE) {
      throw new Error('Угол зенковки должен быть от 30° до 170°.');
    }
    if (holeDiameter !== undefined) {
      const depth = holeModifierDepth({ kind: 'countersink', diameter, angle }, holeDiameter);
      if (!(depth > 1e-9) || !Number.isFinite(depth)) throw new Error('Проверьте диаметр и угол зенковки.');
      if (blindDistance !== undefined && depth >= blindDistance - 1e-6) {
        throw new Error('Зенковка не помещается в глубину отверстия.');
      }
    }
    return { kind: 'countersink', diameter, angle };
  }
  throw new Error('Проверьте параметры фасонного отверстия.');
}
