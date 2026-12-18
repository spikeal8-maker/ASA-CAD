import type { CadCommandId, CadCommandResult } from '../../contracts/commands';
import type { CadPartDocument, CadSketch, CadSketchLineEntity } from '../../contracts/document';
import type { CadSketchEntityId, CadSketchId } from '../../contracts/ids';
import { createCadId } from '../../contracts/ids';
import { buildSketchFillet } from '../SketchFilletGeometry';
import {
  CREATE_SKETCH_FIRST,
  ENABLED,
  defineSketchCommandHandler,
  requireSketch,
  requireSketchEntity,
  type SketchCommandHandlerMap,
} from './SketchCommandHandlerShared';
import { reconcileTrimExtendDependencies } from './SketchTrimExtendReconcile';

export const SKETCH_FILLET_COMMAND_IDS = ['sketch.fillet'] as const satisfies readonly CadCommandId[];

export type SketchFilletCommandId = typeof SKETCH_FILLET_COMMAND_IDS[number];

interface FilletPayloadShape {
  sketchId: CadSketchId;
  entityIds?: readonly [CadSketchEntityId, CadSketchEntityId];
  aEntityId?: CadSketchEntityId;
  bEntityId?: CadSketchEntityId;
  radius: number;
}

function assertNotFixed(part: CadPartDocument, sketch: CadSketch, entityId: CadSketchEntityId): void {
  const fixed = part.constraints.some((constraint) => (
    constraint.type === 'fixed'
    && sketch.constraintIds.includes(constraint.id)
    && constraint.entityIds.includes(entityId)
  ));
  if (fixed) throw new Error('Зафиксированный отрезок нельзя скруглить (fixed sketch entity)');
}

function resolveEntityIds(payload: FilletPayloadShape): [CadSketchEntityId, CadSketchEntityId] {
  const ids = Array.isArray(payload.entityIds)
    ? payload.entityIds
    : [payload.aEntityId, payload.bEntityId];
  if (ids.length !== 2 || !ids[0] || !ids[1]) {
    throw new Error('Выберите два отрезка для скругления');
  }
  return [ids[0], ids[1]];
}

function filletAvailability(part: CadPartDocument) {
  if (!part.sketches.length) return CREATE_SKETCH_FIRST;
  const eligible = part.sketches.some(
    (sketch) => sketch.entities.filter((entity) => entity.type === 'line').length >= 2,
  );
  if (eligible) return ENABLED;
  return {
    enabled: false,
    reason: 'Create two sketch lines first · Создайте два отрезка эскиза',
  };
}

export const sketchFilletCommandHandlers = {
  'sketch.fillet': defineSketchCommandHandler<'sketch.fillet'>({
    availability: (part) => filletAvailability(part),
    execute: (part, command): CadCommandResult => {
      const payload = command.payload as unknown as FilletPayloadShape;
      const sketch = requireSketch(part, payload.sketchId);
      const [aId, bId] = resolveEntityIds(payload);
      const aEntity = requireSketchEntity(sketch, aId);
      const bEntity = requireSketchEntity(sketch, bId);
      // Validate radius, entity types, adjacency and the full result before any mutation.
      const built = buildSketchFillet(aEntity, bEntity, payload.radius);
      if (!built.ok) throw new Error(built.message);
      assertNotFixed(part, sketch, aId);
      assertNotFixed(part, sketch, bId);

      const { geometry } = built;
      const aIndex = sketch.entities.findIndex((item) => item.id === aId);
      const bIndex = sketch.entities.findIndex((item) => item.id === bId);
      if (aIndex < 0 || bIndex < 0) throw new Error('Выбранный элемент эскиза недоступен');
      const plannedA = geometry.lines[0];
      const plannedB = geometry.lines[1];
      const nextA: CadSketchLineEntity = { id: aId, type: 'line', data: plannedA.data };
      const nextB: CadSketchLineEntity = { id: bId, type: 'line', data: plannedB.data };
      sketch.entities[aIndex] = nextA;
      sketch.entities[bIndex] = nextB;

      const warnings: string[] = [];
      const reconciledA = reconcileTrimExtendDependencies({
        part,
        sketch,
        targetId: aId,
        oldType: 'line',
        newType: 'line',
        endpointUse: plannedA.endpointUse,
        primary: nextA,
      });
      warnings.push(...reconciledA.warnings);
      const reconciledB = reconcileTrimExtendDependencies({
        part,
        sketch,
        targetId: bId,
        oldType: 'line',
        newType: 'line',
        endpointUse: plannedB.endpointUse,
        primary: nextB,
      });
      warnings.push(...reconciledB.warnings);

      const arcId = createCadId<CadSketchEntityId>('entity');
      sketch.entities.push({ id: arcId, type: 'arc', data: geometry.arc });
      return {
        ok: true,
        changed: true,
        createdIds: [arcId],
        ...(warnings.length ? { warnings } : {}),
      };
    },
  }),
} satisfies SketchCommandHandlerMap<SketchFilletCommandId>;
