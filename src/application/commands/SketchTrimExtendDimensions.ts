import type {
  CadDimension, CadSketch, CadSketchArcData, CadSketchEntity, CadSketchLineData,
} from '../../contracts/document';
import type { CadSketchEntityId } from '../../contracts/ids';
import type { SketchTrimExtendReconcileInput } from './SketchTrimExtendReconcile';

const MIN_DIMENSION_VALUE = 1e-7;

function otherEntityType(sketch: CadSketch, entityId: CadSketchEntityId): CadSketchEntity['type'] | null {
  return sketch.entities.find((entity) => entity.id === entityId)?.type ?? null;
}

function lineLength(data: CadSketchLineData): number {
  return Math.hypot(data.to[0] - data.from[0], data.to[1] - data.from[1]);
}

function arcChord(data: CadSketchArcData): number {
  const start = data.startAngle;
  const end = data.startAngle + (data.endAngle - data.startAngle);
  const x1 = data.center[0] + data.radius * Math.cos(start);
  const y1 = data.center[1] + data.radius * Math.sin(start);
  const x2 = data.center[0] + data.radius * Math.cos(end);
  const y2 = data.center[1] + data.radius * Math.sin(end);
  return Math.hypot(x2 - x1, y2 - y1);
}

function formatValue(value: number): string {
  return String(Number(value.toFixed(6)));
}

function setValue(dimension: CadDimension, value: number, warnings: string[]): false {
  const previous = dimension.value;
  dimension.value = value;
  warnings.push(`Размер ${dimension.id} пересчитан: ${formatValue(previous)} → ${formatValue(value)}`);
  return false;
}

/** Keeps compatible dimensions in sync with trimmed/extended geometry; drops incompatible ones with warnings. */
export function reconcileDimension(
  dimension: CadDimension, input: SketchTrimExtendReconcileInput, warnings: string[],
): boolean {
  const { sketch, targetId, oldType, newType, primary } = input;
  const drop = (): boolean => {
    warnings.push(`Удалён размер ${dimension.id}: несовместим с изменённым элементом`);
    return true;
  };
  if (dimension.type === 'linear') {
    if (dimension.entityIds.length !== 1) return drop();
    if (newType === 'line' && primary.type === 'line') {
      const value = lineLength(primary.data);
      return value > MIN_DIMENSION_VALUE ? setValue(dimension, value, warnings) : drop();
    }
    if (newType === 'arc' && primary.type === 'arc') {
      if (oldType === 'circle') return drop();
      const value = arcChord(primary.data);
      return value > MIN_DIMENSION_VALUE ? setValue(dimension, value, warnings) : drop();
    }
    return drop();
  }
  if (dimension.type === 'horizontal' || dimension.type === 'vertical') {
    if (newType !== 'line' || primary.type !== 'line') return drop();
    const axis = dimension.type === 'horizontal' ? 0 : 1;
    const span = Math.abs(primary.data.to[axis] - primary.data.from[axis]);
    return span > MIN_DIMENSION_VALUE ? setValue(dimension, span, warnings) : drop();
  }
  if (dimension.type === 'diameter') return newType === 'circle' ? false : drop();
  if (dimension.type === 'radius') return newType === 'circle' || newType === 'arc' ? false : drop();
  if (dimension.type === 'angular') {
    if (newType !== 'line') return drop();
    if (dimension.entityIds.length !== 2) return drop();
    const otherId = dimension.entityIds[0] === targetId ? dimension.entityIds[1] : dimension.entityIds[0];
    return otherEntityType(sketch, otherId) === 'line' ? false : drop();
  }
  return drop();
}
