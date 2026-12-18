import type { CadCommandId, CadCommandResult } from '../../contracts/commands';
import type { CadSketchEntity } from '../../contracts/document';
import type { CadSketchEntityId } from '../../contracts/ids';
import { createCadId } from '../../contracts/ids';
import { buildSketchOffset, sketchOffsetEntity } from '../SketchOffsetGeometry';
import {
  defineSketchCommandHandler,
  requireSketch,
  requireSketchAvailability,
  requireSketchEntity,
  type SketchCommandHandlerMap,
} from './SketchCommandHandlerShared';

export const SKETCH_OFFSET_COMMAND_IDS = ['sketch.offset'] as const satisfies readonly CadCommandId[];

export type SketchOffsetCommandId = typeof SKETCH_OFFSET_COMMAND_IDS[number];

export const sketchOffsetCommandHandlers = {
  'sketch.offset': defineSketchCommandHandler<'sketch.offset'>({
    availability: requireSketchAvailability,
    execute: (part, command) => {
      const sketch = requireSketch(part, command.payload.sketchId);
      const source = requireSketchEntity(sketch, command.payload.entityId);
      // Validate and derive the full result before pushing so direct handler
      // callers remain atomic; CadApplicationImpl additionally owns history rollback.
      const built = buildSketchOffset(source, command.payload.distance, command.payload.side);
      if (!built.ok) throw new Error(built.message);
      const id = createCadId<CadSketchEntityId>('entity');
      const entity: CadSketchEntity = sketchOffsetEntity(built.geometry, id);
      sketch.entities.push(entity);
      const createdIds: NonNullable<CadCommandResult['createdIds']> = [id];
      return { ok: true, changed: true, createdIds };
    },
  }),
} satisfies SketchCommandHandlerMap<SketchOffsetCommandId>;
