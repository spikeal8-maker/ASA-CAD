import type { CadDimension, CadPartDocument } from '../../contracts/document';
import type { CadDimensionId } from '../../contracts/ids';

export type FusionParameterDimensionType = CadDimension['type'];

export interface FusionParameterRow {
  dimensionId: CadDimensionId;
  label: string;
  rawName?: string;
  type: FusionParameterDimensionType;
  typeLabel: string;
  unit: 'мм' | '°';
  value: number;
  driving: boolean;
  sketchId: string;
  sketchName: string;
  sketchSupport: string;
}

export interface FusionParameterGroup {
  sketchId: string;
  sketchName: string;
  sketchSupport: string;
  rows: FusionParameterRow[];
}

export interface FusionParameterModel {
  groups: FusionParameterGroup[];
  rows: FusionParameterRow[];
  dimensionCount: number;
  drivingCount: number;
  sketchCount: number;
  featureCount: number;
  bodyCount: number;
}

export function parameterTypeLabel(type: FusionParameterDimensionType): string {
  switch (type) {
    case 'linear': return 'Линейный размер';
    case 'horizontal': return 'Горизонтальный размер';
    case 'vertical': return 'Вертикальный размер';
    case 'diameter': return 'Диаметральный размер';
    case 'radius': return 'Радиальный размер';
    case 'angular': return 'Угловой размер';
  }
}

export function parameterUnit(type: FusionParameterDimensionType): 'мм' | '°' {
  return type === 'angular' ? '°' : 'мм';
}

/** Human-readable parameter name: authored names first, otherwise d1, d2… in document order. */
export function parameterLabel(dimension: CadDimension, ordinal: number): string {
  const name = dimension.name?.trim();
  if (name === 'width') return 'Ширина';
  if (name === 'height') return 'Высота';
  if (name === 'diameter') return 'Диаметр';
  if (name === 'radius') return 'Радиус';
  if (name) return name;
  return `d${ordinal}`;
}

export function buildFusionParameterModel(document: Readonly<CadPartDocument> | null): FusionParameterModel {
  if (!document || document.kind !== 'part') {
    return { groups: [], rows: [], dimensionCount: 0, drivingCount: 0, sketchCount: 0, featureCount: 0, bodyCount: 0 };
  }
  const ordinalById = new Map<string, number>();
  document.dimensions.forEach((dimension, index) => ordinalById.set(dimension.id, index + 1));
  const dimensionById = new Map<string, CadDimension>();
  document.dimensions.forEach((dimension) => dimensionById.set(dimension.id, dimension));
  const claimed = new Set<string>();
  const groups: FusionParameterGroup[] = [];
  const rows: FusionParameterRow[] = [];
  for (const sketch of document.sketches) {
    const groupRows: FusionParameterRow[] = [];
    for (const dimensionId of sketch.dimensionIds) {
      const dimension = dimensionById.get(dimensionId);
      if (!dimension || !dimension.driving) continue;
      claimed.add(dimension.id);
      const row: FusionParameterRow = {
        dimensionId: dimension.id,
        label: parameterLabel(dimension, ordinalById.get(dimension.id) ?? rows.length + 1),
        rawName: dimension.name,
        type: dimension.type,
        typeLabel: parameterTypeLabel(dimension.type),
        unit: parameterUnit(dimension.type),
        value: dimension.value,
        driving: dimension.driving,
        sketchId: sketch.id,
        sketchName: sketch.name,
        sketchSupport: sketch.support,
      };
      groupRows.push(row);
      rows.push(row);
    }
    if (groupRows.length > 0) {
      groups.push({ sketchId: sketch.id, sketchName: sketch.name, sketchSupport: sketch.support, rows: groupRows });
    }
  }
  const unownedRows: FusionParameterRow[] = [];
  document.dimensions.forEach((dimension, index) => {
    if (!dimension.driving || claimed.has(dimension.id)) return;
    unownedRows.push({
      dimensionId: dimension.id,
      label: parameterLabel(dimension, index + 1),
      rawName: dimension.name,
      type: dimension.type,
      typeLabel: parameterTypeLabel(dimension.type),
      unit: parameterUnit(dimension.type),
      value: dimension.value,
      driving: dimension.driving,
      sketchId: '',
      sketchName: 'Без эскиза',
      sketchSupport: '',
    });
  });
  if (unownedRows.length > 0) {
    groups.push({ sketchId: '', sketchName: 'Без эскиза', sketchSupport: '', rows: unownedRows });
    rows.push(...unownedRows);
  }
  return {
    groups,
    rows,
    dimensionCount: document.dimensions.length,
    drivingCount: rows.length,
    sketchCount: document.sketches.length,
    featureCount: document.features.length,
    bodyCount: document.bodies.length,
  };
}

/** Accepts both decimal dots and commas like the other Fusion numeric panels. */
export function parseParameterInput(text: string): number {
  const trimmed = text.trim();
  if (!trimmed || !/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(trimmed)) return Number.NaN;
  const value = Number(trimmed.replace(',', '.'));
  return Number.isFinite(value) ? value : Number.NaN;
}

export function formatParameterInput(value: number): string {
  if (!Number.isFinite(value)) return '';
  const rounded = Math.round(value * 1e4) / 1e4;
  const safe = Object.is(rounded, -0) ? 0 : rounded;
  return safe.toString().replace('.', ',');
}

/** Mirrors core part.dimension.setValue/contract rules: positive finite, angular 0..180°. */
export function parameterValueError(type: FusionParameterDimensionType, value: number): string | null {
  if (!Number.isFinite(value)) return 'Введите числовое значение';
  if (type === 'angular') {
    if (value <= 0) return 'Угол должен быть больше 0°';
    if (value >= 180) return 'Угол должен быть меньше 180°';
    return null;
  }
  if (value <= 0) return 'Значение должно быть больше 0 мм';
  return null;
}
