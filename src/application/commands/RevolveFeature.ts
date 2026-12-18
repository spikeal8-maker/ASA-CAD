import type { CadCommand, CadCommandResult } from '../../contracts/commands';
import type { CadPartDocument } from '../../contracts/document';
import { createCadId, type CadBodyId, type CadFeatureId } from '../../contracts/ids';

type RevolveCommand = CadCommand<'feature.revolve' | 'feature.cutRevolve'>;

/** Validate serializable Revolve intent and append its feature record. */
export function applyRevolveFeature(part: CadPartDocument, command: RevolveCommand): CadCommandResult {
  const payload = command.payload;
  const sketch = part.sketches.find((item) => item.id === payload.sketchId);
  if (!sketch) throw new Error(`Unknown sketch: ${payload.sketchId}`);
  if (typeof payload.angle !== 'number' || !Number.isFinite(payload.angle)
    || payload.angle <= 0 || payload.angle > 360) {
    throw new Error('Угол вращения должен быть больше 0° и не превышать 360°.');
  }
  const axis = payload.axis;
  if (axis !== 'horizontal' && axis !== 'vertical') {
    if (!axis || typeof axis !== 'object' || typeof axis.entityId !== 'string') {
      throw new Error('Укажите ось вращения: горизонтальную, вертикальную или отрезок эскиза.');
    }
    const entity = sketch.entities.find((item) => item.id === axis.entityId);
    if (!entity || entity.type !== 'line') {
      throw new Error('Ось вращения должна ссылаться на отрезок выбранного эскиза.');
    }
    const dx = entity.data.to[0] - entity.data.from[0];
    const dy = entity.data.to[1] - entity.data.from[1];
    if (!(Math.hypot(dx, dy) > 1e-9)) throw new Error('Ось вращения не может иметь нулевую длину.');
  }
  const cut = command.id === 'feature.cutRevolve';
  const type = cut ? 'cut-revolve' : 'revolve';
  const featureId = createCadId<CadFeatureId>('feature');
  part.features.push({
    id: featureId,
    type,
    name: `${cut ? 'Вырезать вращением' : 'Элемент вращения'} ${part.features.filter((item) => item.type === type).length + 1}`,
    suppressed: false,
    parameters: { ...structuredClone(payload) },
    inputReferences: [],
  });
  const createdIds: Array<CadFeatureId | CadBodyId> = [featureId];
  if (!cut && part.bodies.length === 0) {
    const bodyId = createCadId<CadBodyId>('body');
    part.bodies.push({ id: bodyId, name: 'Тело 1', visible: true });
    createdIds.push(bodyId);
  }
  return { ok: true, changed: true, createdIds };
}
