import type { CadCommand } from '../../contracts/commands';
import type { CadPartDocument } from '../../contracts/document';
import { checkPrimitive, heightOf, polygon, turned, type Primitive, type XY } from '../../contracts/primitive';
import { rectangleDimensions } from '../../contracts/rectangleCommands';
import { applySketchGrowthCommand, type SketchGrowthCommand } from './SketchCommandHandlers';

type Operation = CadCommand<'feature.extrude' | 'feature.cutExtrude' | 'feature.revolve' | 'feature.cutRevolve'>;

/** Build on the caller's transactional draft. No primitive records in the saved format. */
export function primitiveFeature(part: CadPartDocument, p: Primitive): Operation {
  checkPrimitive(p);
  if (part.units !== 'mm') throw Error('Фигуры требуют деталь в миллиметрах');
  if (p.cut && !part.bodies.length) throw Error('Сначала добавьте тело');
  const { x, y, kind, cut, width, length, wall } = p;
  const r = width / 2, h = heightOf(p);
  function run(step: SketchGrowthCommand) {
    const result = applySketchGrowthCommand(part, step);
    if (!result.ok) throw Error(result.error?.message ?? 'Не удалось построить профиль');
  }
  run({ id: 'sketch.create', payload: { support: turned(kind) ? 'XZ' : 'XY' } });
  const sketch = part.sketches[part.sketches.length - 1];
  const sketchId = sketch.id;
  const line = (from: XY, to: XY) => run({ id: 'sketch.line', payload: { sketchId, from, to } });
  const circle = (center: XY, diameter: number) => run({ id: 'sketch.circle', payload: { sketchId, center, diameter } });
  const finish = () => run({ id: 'sketch.finish', payload: { sketchId } });
  if (turned(kind)) {
    if (kind === 'torus') {
      circle([x + r - wall / 2, wall / 2], wall);
    } else {
      if (kind !== 'sphere') line([x, 0], [x + r, 0]);
      if (kind === 'cone') line([x + r, 0], [x, h]);
      else run({ id: 'sketch.arc', payload: { sketchId,
        center: [x, kind === 'sphere' ? r : 0], start: [kind === 'sphere' ? x : x + r, 0], end: [x, h] } });
      line([x, h], [x, 0]);
    }
    line([x, 0], [x, h]);
    const entityId = sketch.entities[sketch.entities.length - 1].id;
    run({ id: 'sketch.construction', payload: { sketchId, entityId } });
    finish();
    return { id: cut ? 'feature.cutRevolve' : 'feature.revolve', payload: { sketchId, angle: 360, axis: { entityId } } };
  }
  if (kind === 'cylinder' || kind === 'tube') {
    circle([x, y], width);
    if (kind === 'tube') circle([x, y], width - wall * 2);
    else run({ id: 'dimension.diameter', payload: { sketchId, entityId: sketch.entities[0].id, value: width } });
  } else if (kind === 'box' && p.angle === 0) {
    run({ id: 'sketch.rectangle', payload: { sketchId, origin: [x - r, y - length / 2], width, height: length } });
    for (const dimension of rectangleDimensions(sketchId, sketch.entities.map(e => e.id), width, length)) run(dimension);
  } else {
    const vertices = polygon(p).map(([a, b]): XY => [x + a, y + b]);
    vertices.forEach((from, i) => line(from, vertices[(i + 1) % vertices.length]));
  }
  finish();
  return cut ? { id: 'feature.cutExtrude', payload: { sketchId, end: 'through-all' } }
    : { id: 'feature.extrude', payload: { sketchId, distance: h } };
}
