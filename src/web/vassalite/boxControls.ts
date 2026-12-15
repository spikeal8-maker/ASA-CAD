import type { CadPartDocument } from '../../contracts/document';
import type { CadSketchLineEntity } from '../../contracts/sketch';

/** Read only an unambiguous D1 rectangle. Names and a matching bounding box are insufficient. */
export function boxControls(part: CadPartDocument) {
  if (part.units !== 'mm') return null;
  if (part.sketches.length !== 1 || part.bodies.length !== 1 || part.features.length !== 1 ||
      part.constraints.length !== 8 || part.dimensions.length !== 2 || !part.bodies[0].visible) return null;
  const [feature] = part.features, [sketch] = part.sketches;
  const { distance, sketchId, symmetric, reverse } = feature.parameters;
  if (feature.suppressed || feature.type !== 'extrude' || feature.inputReferences.length ||
      sketch.id !== sketchId || sketch.support !== 'XY' || reverse || symmetric ||
      typeof distance !== 'number' || !Number.isFinite(distance) || distance <= 0) return null;

  const edges = sketch.entities.filter((e): e is CadSketchLineEntity => e.type === 'line' && !e.data.construction);
  if (sketch.entities.length !== 4 || edges.length !== 4 || new Set(edges.map(e => e.id)).size !== 4) return null;
  if (sketch.constraintIds.length !== 8 || new Set(part.constraints.map(c => c.id)).size !== 8 ||
      !part.constraints.every(c => sketch.constraintIds.includes(c.id))) return null;
  for (const [i, edge] of edges.entries()) {
    const next = edges[(i + 1) % 4];
    const { from, to } = edge.data;
    const axis = i % 2, other = 1 - axis;
    if (from[other] !== to[other] || (to[axis] - from[axis]) * (i < 2 ? 1 : -1) <= 0 ||
        to[0] !== next.data.from[0] || to[1] !== next.data.from[1]) return null;
    const direction = axis === 0 ? 'horizontal' : 'vertical';
    if (!part.constraints.some(c => c.type === direction && c.entityIds[0] === edge.id)) return null;
    if (!part.constraints.some(c => c.type === 'coincident' && c.entityIds[0] === edge.id && c.entityIds[1] === next.id &&
        c.data.refs[0].entityId === edge.id && c.data.refs[0].point === 'b' &&
        c.data.refs[1].entityId === next.id && c.data.refs[1].point === 'a')) return null;
  }
  if (sketch.dimensionIds.length !== 2 || new Set(part.dimensions.map(d => d.id)).size !== 2) return null;
  const dimension = (edge: CadSketchLineEntity) => part.dimensions.find(d =>
    d.type === 'linear' && d.driving && d.entityIds.length === 1 && d.entityIds[0] === edge.id &&
    sketch.dimensionIds.includes(d.id) && Number.isFinite(d.value) && d.value > 0);
  const x = dimension(edges[0]), y = dimension(edges[1]);
  return x && y ? { x, y, distance } : null;
}
