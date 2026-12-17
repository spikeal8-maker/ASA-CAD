import type { CadCommand, CadCommandAvailability } from '../../contracts/commands';
import type { CadPartDocument } from '../../contracts/document';
import type { CadSketchId } from '../../contracts/ids';
import { centeredRectangle, rectangleDimensions } from '../../contracts/rectangleCommands';
import { applySketchGrowthCommand, type SketchGrowthCommand } from './SketchCommandHandlers';

export function boxAvailability(part: CadPartDocument): CadCommandAvailability {
  if (part.units !== 'mm') return { enabled: false, reason: 'Брусок требует деталь в миллиметрах' };
  if (part.sketches.length || part.bodies.length || part.features.length || part.constraints.length ||
      part.dimensions.length || part.stableReferences.length)
    return { enabled: false, reason: 'Брусок можно добавить в пустую деталь' };
  return { enabled: true };
}

/** Additive Fusion box: a new XY prism unioned into any mm Part by the core extrude. */
export function boxAdditiveAvailability(part: CadPartDocument): CadCommandAvailability {
  if (part.units !== 'mm') return { enabled: false, reason: 'Брусок требует деталь в миллиметрах' };
  return { enabled: true };
}

function nextSketchName(part: CadPartDocument): string {
  const names = new Set(part.sketches.map(sketch => sketch.name));
  let index = part.sketches.length + 1;
  while (names.has(`Эскиз ${index}`)) index++;
  return `Эскиз ${index}`;
}

/** Resolve one template to ordinary v4 intent. CadApplication owns the single history entry. */
export function boxExtrusion(part: CadPartDocument, command: CadCommand<'feature.box'>): CadCommand<'feature.extrude'> {
  const additive = command.payload.additive === true;
  const availability = additive ? boxAdditiveAvailability(part) : boxAvailability(part);
  if (!availability.enabled) throw new Error(availability.reason);
  const { sizeX, sizeY, sizeZ } = command.payload;
  if (![sizeX, sizeY, sizeZ].every(n => Number.isFinite(n) && n >= 0.01 && n <= 100000))
    throw new Error('Размеры бруска должны быть от 0,01 до 100 000 мм');

  function run(step: SketchGrowthCommand) {
    const result = applySketchGrowthCommand(part, step);
    if (!result.ok) throw new Error(result.error?.message ?? 'Не удалось создать профиль бруска');
    return result;
  }

  const created = run({ id: 'sketch.create', payload: additive
    ? { support: 'XY', name: nextSketchName(part) }
    : { support: 'XY' } });
  const sketchId = created.createdIds?.[0] as CadSketchId | undefined;
  const sketch = sketchId ? part.sketches.find(item => item.id === sketchId) : part.sketches[0];
  if (!sketch) throw new Error('Не удалось создать эскиз бруска');
  run(centeredRectangle(sketch.id, sizeX, sizeY));
  const edges = sketch.entities.map(edge => edge.id);
  for (const dimension of rectangleDimensions(sketch.id, edges, sizeX, sizeY)) run(dimension);
  run({ id: 'sketch.finish', payload: { sketchId: sketch.id } });
  return { id: 'feature.extrude', payload: { sketchId: sketch.id, distance: sizeZ } };
}
