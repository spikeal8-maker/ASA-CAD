import type {
  CadConstraint, CadPartDocument, CadSketch, CadSketchEntity,
} from '../../contracts/document';
import type {
  CadConstraintId, CadDimensionId, CadSketchEntityId,
} from '../../contracts/ids';
import type { CadConstraintPointReference } from '../../contracts/sketch';
import type { EndpointUse } from '../SketchCurveGeometry';
import { reconcileDimension } from './SketchTrimExtendDimensions';

export interface SketchTrimExtendReconcileInput {
  part: CadPartDocument;
  sketch: CadSketch;
  targetId: CadSketchEntityId;
  oldType: CadSketchEntity['type'];
  newType: CadSketchEntity['type'];
  endpointUse: { a: EndpointUse; b: EndpointUse };
  primary: CadSketchEntity;
}

export interface SketchTrimExtendReconcileResult {
  warnings: string[];
}

function referencesTargetRef(ref: CadConstraintPointReference, targetId: CadSketchEntityId): boolean {
  return ref.entityId === targetId;
}

function constraintMentionsTarget(constraint: CadConstraint, targetId: CadSketchEntityId): boolean {
  if (constraint.entityIds.includes(targetId)) return true;
  switch (constraint.type) {
    case 'coincident':
    case 'symmetric':
      return constraint.data.refs.some((ref) => referencesTargetRef(ref, targetId));
    case 'pointOnCurve':
      return referencesTargetRef(constraint.data.source, targetId);
    default:
      return false;
  }
}

function otherEntityType(sketch: CadSketch, entityId: CadSketchEntityId): CadSketchEntity['type'] | null {
  return sketch.entities.find((entity) => entity.id === entityId)?.type ?? null;
}

function canUseLineOrientation(sketch: CadSketch, targetId: CadSketchEntityId): boolean {
  return sketch.entities.find((entity) => entity.id === targetId)?.type === 'line';
}

function hasLinePair(sketch: CadSketch, constraint: CadConstraint, targetId: CadSketchEntityId): boolean {
  if (constraint.entityIds.length !== 2) return false;
  const otherId = constraint.entityIds[0] === targetId ? constraint.entityIds[1] : constraint.entityIds[0];
  return canUseLineOrientation(sketch, targetId) && otherEntityType(sketch, otherId) === 'line';
}

function endpointRefKept(
  ref: CadConstraintPointReference, targetId: CadSketchEntityId, endpointUse: { a: EndpointUse; b: EndpointUse },
): boolean {
  if (!referencesTargetRef(ref, targetId)) return true;
  if (ref.point !== 'a' && ref.point !== 'b') return false;
  return endpointUse[ref.point] === 'keep';
}

function constraintDropReason(
  constraint: CadConstraint, input: SketchTrimExtendReconcileInput,
): string | null {
  const { sketch, targetId, oldType, newType, endpointUse } = input;
  if (constraint.type === 'fixed') return 'жёсткая фиксация изменённого элемента';
  if (oldType === 'circle' && newType === 'arc') {
    switch (constraint.type) {
      case 'tangent':
      case 'concentric':
        return 'ограничение требует окружность';
      case 'equal': {
        if (constraint.entityIds.length !== 2) return 'несовместимое ограничение равенства';
        const otherId = constraint.entityIds[0] === targetId ? constraint.entityIds[1] : constraint.entityIds[0];
        const kind = otherEntityType(sketch, otherId);
        return kind === 'circle' || kind === 'arc' ? null : 'ограничение требует линии или окружности';
      }
      default:
        return 'ограничение несовместимо с дугой';
    }
  }
  if (newType !== 'line') {
    if (constraint.type === 'equal') {
      if (constraint.entityIds.length !== 2) return 'несовместимое ограничение равенства';
      const otherId = constraint.entityIds[0] === targetId ? constraint.entityIds[1] : constraint.entityIds[0];
      const kind = otherEntityType(sketch, otherId);
      return kind === 'circle' || kind === 'arc' ? null : 'ограничение равенства требует линий или окружностей';
    }
    return 'ограничение несовместимо с дугой';
  }
  switch (constraint.type) {
    case 'horizontal':
    case 'vertical':
      return canUseLineOrientation(sketch, targetId) ? null : 'ограничение требует отрезок';
    case 'parallel':
    case 'perpendicular':
    case 'equal':
      return hasLinePair(sketch, constraint, targetId) ? null : 'ограничение требует два отрезка';
    case 'tangent': {
      if (constraint.entityIds.length !== 2) return 'несовместимое ограничение касания';
      const otherId = constraint.entityIds[0] === targetId ? constraint.entityIds[1] : constraint.entityIds[0];
      const kind = otherEntityType(sketch, otherId);
      return kind === 'circle' || kind === 'arc' ? null : 'ограничение касания требует окружность или дугу';
    }
    case 'concentric':
      return 'концентричность несовместима с отрезком';
    case 'coincident': {
      if (!constraint.data.refs.some((ref) => referencesTargetRef(ref, targetId))) {
        return 'несовместимое ограничение совпадения';
      }
      return constraint.data.refs.every((ref) => endpointRefKept(ref, targetId, endpointUse))
        ? null
        : 'конечная точка изменённого отрезка удалена или смещена';
    }
    case 'symmetric': {
      if (constraint.entityIds[2] === targetId) return null;
      if (!constraint.data.refs.some((ref) => referencesTargetRef(ref, targetId))) {
        return 'несовместимое ограничение симметрии';
      }
      return constraint.data.refs.every((ref) => endpointRefKept(ref, targetId, endpointUse))
        ? null
        : 'конечная точка изменённого отрезка удалена или смещена';
    }
    case 'pointOnCurve': {
      const source = constraint.data.source;
      if (referencesTargetRef(source, targetId)) {
        return endpointRefKept(source, targetId, endpointUse)
          ? null
          : 'конечная точка изменённого отрезка удалена или смещена';
      }
      if (constraint.entityIds[1] === targetId) return null;
      return 'несовместимое ограничение точка-на-кривой';
    }
    default:
      return null;
  }
}

export function reconcileTrimExtendDependencies(
  input: SketchTrimExtendReconcileInput,
): SketchTrimExtendReconcileResult {
  const warnings: string[] = [];
  const { part, sketch, targetId } = input;

  const droppedConstraints = new Set<CadConstraintId>();
  for (const constraint of part.constraints) {
    if (!constraintMentionsTarget(constraint, targetId)) continue;
    const reason = constraintDropReason(constraint, input);
    if (!reason) continue;
    droppedConstraints.add(constraint.id);
    warnings.push(`Удалено ограничение ${constraint.id} (${constraint.type}): ${reason}`);
  }
  if (droppedConstraints.size) {
    sketch.constraintIds = sketch.constraintIds.filter((id) => !droppedConstraints.has(id));
    part.constraints = part.constraints.filter((constraint) => !droppedConstraints.has(constraint.id));
  }

  const droppedDimensions = new Set<CadDimensionId>();
  for (const dimension of part.dimensions) {
    if (!dimension.entityIds.includes(targetId)) continue;
    if (reconcileDimension(dimension, input, warnings)) droppedDimensions.add(dimension.id);
  }
  if (droppedDimensions.size) {
    sketch.dimensionIds = sketch.dimensionIds.filter((id) => !droppedDimensions.has(id));
    part.dimensions = part.dimensions.filter((dimension) => !droppedDimensions.has(dimension.id));
  }
  return { warnings };
}
