import type { CadRevolveAxis } from '../../contracts/commands';
import type { CadSketchEntityId } from '../../contracts/ids';

export function parseRevolveNumber(text: string): number | null {
  const trimmed = text.trim();
  if (!/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(trimmed)) return null;
  const value = Number(trimmed.replace(',', '.'));
  return Number.isFinite(value) ? value : null;
}

export function formatNumber(value: number): string {
  return Number.isFinite(value) ? Number(value.toFixed(4)).toString() : '';
}

export function axisValue(axis: CadRevolveAxis): string {
  return typeof axis === 'string' ? axis : `line:${axis.entityId}`;
}

export function parseAxis(value: string): CadRevolveAxis {
  if (value === 'horizontal' || value === 'vertical') return value;
  if (value.startsWith('line:')) return { entityId: value.slice(5) as CadSketchEntityId };
  return 'horizontal';
}
