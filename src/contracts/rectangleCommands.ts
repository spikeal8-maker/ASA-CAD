import type { CadCommand } from './commands';
import type { CadSketchEntityId, CadSketchId } from './ids';

/** Both the numeric sketch tool and the box template use the same XY convention. */
export function centeredRectangle(sketchId: CadSketchId, width: number, height: number): CadCommand<'sketch.rectangle'> {
  return { id: 'sketch.rectangle', payload: { sketchId, origin: [-width / 2, -height / 2], width, height } };
}

export function rectangleDimensions(sketchId: CadSketchId, edges: CadSketchEntityId[], width: number, height: number):
  CadCommand<'dimension.linear'>[] {
  if (edges.length !== 4) throw new Error('Ожидались четыре стороны прямоугольника');
  return [
    { id: 'dimension.linear', payload: { sketchId, entityIds: [edges[0]], value: width, name: 'width' } },
    { id: 'dimension.linear', payload: { sketchId, entityIds: [edges[1]], value: height, name: 'height' } },
  ];
}
