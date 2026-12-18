import type { CadCommandId, CadCommandResult } from '../../contracts/commands';
import type { CadPartDocument, CadSketch, CadSketchEntity } from '../../contracts/document';
import type { CadSketchEntityId, CadSketchId } from '../../contracts/ids';
import { createCadId } from '../../contracts/ids';
import { planSketchExtend } from '../SketchExtendPlanner';
import { planSketchTrim } from '../SketchTrimPlanner';
import type { SketchExtendPlan } from '../SketchExtendPlanner';
import type { SketchTrimExtendFailure, SketchTrimPlan } from '../SketchTrimExtendGeometry';
import {
  CREATE_SKETCH_FIRST, ENABLED, defineSketchCommandHandler, requireSketch, requireSketchEntity,
  type SketchCommandHandlerMap,
} from './SketchCommandHandlerShared';
import { reconcileTrimExtendDependencies } from './SketchTrimExtendReconcile';

export const SKETCH_TRIM_EXTEND_COMMAND_IDS = [
  'sketch.trim',
  'sketch.extend',
] as const satisfies readonly CadCommandId[];

export type SketchTrimExtendCommandId = typeof SKETCH_TRIM_EXTEND_COMMAND_IDS[number];

function assertNotFixed(part: CadPartDocument, sketch: CadSketch, entityId: CadSketchEntityId): void {
  const fixed = part.constraints.some((constraint) => (
    constraint.type === 'fixed'
    && sketch.constraintIds.includes(constraint.id)
    && constraint.entityIds.includes(entityId)
  ));
  if (fixed) throw new Error('Fixed sketch entity cannot be trimmed or extended');
}

function applyPlan(
  part: CadPartDocument,
  sketch: CadSketch,
  entityId: CadSketchEntityId,
  plan: SketchTrimPlan | SketchExtendPlan,
): CadCommandResult {
  const index = sketch.entities.findIndex((item) => item.id === entityId);
  if (index < 0) throw new Error(`Unknown sketch entity: ${entityId}`);
  const oldType = sketch.entities[index].type;
  const newType = plan.primary.type;

  sketch.entities[index] = plan.primary;
  let secondaryId: CadSketchEntityId | null = null;
  if ('secondary' in plan && plan.secondary) {
    secondaryId = createCadId<CadSketchEntityId>('entity');
    const secondaryEntity: CadSketchEntity = plan.secondary.type === 'line'
      ? { id: secondaryId, type: 'line', data: plan.secondary.data }
      : { id: secondaryId, type: 'arc', data: plan.secondary.data };
    sketch.entities.push(secondaryEntity);
  }

  const reconciled = reconcileTrimExtendDependencies({
    part,
    sketch,
    targetId: entityId,
    oldType,
    newType,
    endpointUse: plan.endpointUse,
    primary: plan.primary,
  });

  return {
    ok: true,
    changed: true,
    ...(secondaryId ? { createdIds: [secondaryId] } : {}),
    ...(reconciled.warnings.length ? { warnings: reconciled.warnings } : {}),
  };
}

function executeTrim(part: CadPartDocument, payload: {
  sketchId: CadSketchId;
  entityId: CadSketchEntityId;
  point: readonly [number, number];
}): CadCommandResult {
  const sketch = requireSketch(part, payload.sketchId);
  const entity = requireSketchEntity(sketch, payload.entityId);
  assertNotFixed(part, sketch, entity.id);
  const plan = planSketchTrim(sketch.entities, entity.id, payload.point);
  if (!plan.ok) throw new Error((plan as SketchTrimExtendFailure).message);
  return applyPlan(part, sketch, entity.id, plan);
}

function executeExtend(part: CadPartDocument, payload: {
  sketchId: CadSketchId;
  entityId: CadSketchEntityId;
  point: readonly [number, number];
}): CadCommandResult {
  const sketch = requireSketch(part, payload.sketchId);
  const entity = requireSketchEntity(sketch, payload.entityId);
  assertNotFixed(part, sketch, entity.id);
  if (entity.type === 'circle') throw new Error('Замкнутую окружность нельзя продлить');
  const plan = planSketchExtend(sketch.entities, entity.id, payload.point);
  if (!plan.ok) throw new Error((plan as SketchTrimExtendFailure).message);
  return applyPlan(part, sketch, entity.id, plan as SketchExtendPlan);
}

function trimExtendAvailability(part: CadPartDocument, tool: 'trim' | 'extend') {
  if (!part.sketches.length) return CREATE_SKETCH_FIRST;
  const eligible = part.sketches.some((sketch) => sketch.entities.some((entity) => (
    tool === 'trim'
      ? entity.type === 'line' || entity.type === 'circle' || entity.type === 'arc'
      : entity.type === 'line' || entity.type === 'arc'
  )));
  if (eligible) return ENABLED;
  return {
    enabled: false,
    reason: tool === 'trim' ? 'Create a sketch line, circle or arc first' : 'Create a sketch line or arc first',
  };
}

export const sketchTrimExtendCommandHandlers = {
  'sketch.trim': defineSketchCommandHandler<'sketch.trim'>({
    availability: (part) => trimExtendAvailability(part, 'trim'),
    execute: (part, command) => executeTrim(part, command.payload),
  }),
  'sketch.extend': defineSketchCommandHandler<'sketch.extend'>({
    availability: (part) => trimExtendAvailability(part, 'extend'),
    execute: (part, command) => executeExtend(part, command.payload),
  }),
} satisfies SketchCommandHandlerMap<SketchTrimExtendCommandId>;
