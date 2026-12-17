import type { CadConstraint, CadSketchEntity } from '../../contracts/document';
import type { CameraAffine } from './SketchScreenGeometry';
import { sketchEntityAnchor } from './sketchPresentation';

/** Local sketch units per stage CSS pixel derived from a ready camera affine. Callers
 * sizing annotation decorations with it keep them screen-constant under camera zoom/tilt;
 * legacy/unsupported presentations fall back to the frame's unit-per-pixel scale. */
export function sketchLocalPerPixel(camera: CameraAffine | null | undefined, fallback: number): number {
  if (!camera) return fallback;
  const det = Math.abs(camera.a * camera.d - camera.b * camera.c);
  return det > 1e-12 && Number.isFinite(det) ? 1 / Math.sqrt(det) : fallback;
}

export const sketchConstraintLabels: Record<string, string> = {
  horizontal: 'H', vertical: 'V', coincident: '●', parallel: '∥', perpendicular: '⊥',
  equal: '=', tangent: 'T', concentric: '◎', symmetric: 'S', fixed: 'F', pointOnCurve: 'P',
};
export const sketchConstraintNames: Record<string, string> = {
  horizontal: 'Горизонтальность', vertical: 'Вертикальность', coincident: 'Совпадение',
  parallel: 'Параллельность', perpendicular: 'Перпендикулярность', equal: 'Равенство',
  tangent: 'Касание', concentric: 'Концентричность', symmetric: 'Симметрия',
  fixed: 'Фиксация', pointOnCurve: 'Точка на кривой',
};

export interface SketchConstraintBadge { constraint: CadConstraint; x: number; y: number }

/** Stagger badges sharing one entity anchor so each constraint glyph stays legible. */
export function sketchConstraintBadges(
  constraints: readonly CadConstraint[], entities: readonly CadSketchEntity[],
  displayedIds: ReadonlySet<string>, localPerPixel: number,
): SketchConstraintBadge[] {
  const placed = new Map<string, number>();
  return constraints.flatMap(constraint => {
    if (!constraint.entityIds.every(id => displayedIds.has(id))) return [];
    const entity = entities.find(candidate => candidate.id === constraint.entityIds[0]);
    if (!entity) return [];
    const anchor = sketchEntityAnchor(entity);
    const key = `${entity.id}:${anchor[0].toFixed(6)}:${anchor[1].toFixed(6)}`;
    const slot = placed.get(key) ?? 0;
    placed.set(key, slot + 1);
    return [{
      constraint,
      x: anchor[0] + (9 + (slot % 2) * 17) * localPerPixel,
      y: -anchor[1] - (9 + Math.floor(slot / 2) * 17) * localPerPixel,
    }];
  });
}
