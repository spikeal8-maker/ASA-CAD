import type { CadFeature, CadPartDocument } from '../../contracts/document';
import { dimensionLabel, dimensionUnit } from '../SketchDimensionPresentation';

export type Property = [string, string];
type Node = { id: string; name: string; from: string[]; to: string[]; properties: Property[] };
export type TreeModel = ReturnType<typeof treeModel>;

function properties(feature: CadFeature): Property[] {
  const p = feature.parameters;
  const fields: Record<string, string> = {
    distance: feature.type === 'cut-extrude' ? 'Глубина' : 'Расстояние',
    radius: 'Радиус', angle: 'Угол', thickness: 'Толщина', start: 'Смещение', coneAngle: 'Угол конуса',
  };
  const rows: Property[] = [];
  for (const [key, name] of Object.entries(fields)) {
    const value = p[key];
    if (typeof value === 'number' && Number.isFinite(value))
      rows.push([name, String(value) + (key.toLowerCase().endsWith('angle') ? '°' : ' мм')]);
  }
  if (p.end === 'through-all') rows.push(['Глубина', 'Через всё']);
  if (feature.type === 'extrude') rows.push(['Направление', p.symmetric ? 'Симметрично' : p.reverse ? 'Обратное' : 'Прямое']);
  if (feature.suppressed) rows.push(['Состояние', 'Исключено из расчёта']);
  return rows;
}

/** Use only references kept by the document. A nearby feature need not be a parent. */
export function treeModel(part: CadPartDocument | null) {
  const nodes = new Map<string, Node>();
  const history: string[] = [];
  const numbers = new Map<string, number>();
  const add = (id: string, name: string, from: string[] = [], properties: Property[] = []) =>
    nodes.set(id, { id, name, from: [...new Set(from)], to: [], properties });
  if (part) {
    add('root', part.title, [], Object.entries(part.variables).map(([key, value]) => [key, String(value)]));
    const owners = new Map<string, string>();
    for (const ref of part.stableReferences) if (ref.ownerFeatureId) owners.set(ref.id, ref.ownerFeatureId);
    for (const plane of part.origin.planes) add(plane, 'Плоскость ' + plane);
    const dimensions = new Map(part.dimensions.map(d => [d.id, d]));
    for (const s of part.sketches) {
      const values: Property[] = [];
      for (const id of s.dimensionIds) {
        const d = dimensions.get(id);
        if (d) values.push([dimensionLabel(d.name, d.type), d.value + ' ' + dimensionUnit(d.type)]);
      }
      add(s.id, s.name, [owners.get(s.support) ?? s.support], values);
    }
    const order = (id: string) => {
      if (numbers.has(id)) return;
      history.push(id);
      numbers.set(id, history.length);
    };
    // Sketches and operations are separate lists. Insert each source before its first use.
    let sketchIndex = 0;
    const indices = new Map<string, number>(part.sketches.map((s, i) => [s.id, i]));
    for (const f of part.features) {
      const parents: string[] = [];
      const id = f.parameters.sketchId;
      if (typeof id === 'string' && indices.has(id)) {
        parents.push(id);
        while (sketchIndex <= indices.get(id)!) order(part.sketches[sketchIndex++]!.id);
      }
      for (const ref of f.inputReferences) {
        const owner = owners.get(ref);
        if (owner) parents.push(owner);
      }
      if (typeof f.parameters.plane === 'string' && nodes.has(f.parameters.plane)) parents.push(f.parameters.plane);
      add(f.id, f.name, parents, properties(f));
      order(f.id);
    }
    for (const s of part.sketches) order(s.id);
    for (const b of part.bodies) {
      add(b.id, b.name, part.bodies.length === 1 ? part.features.filter(f => !f.suppressed).map(f => f.id) : []);
    }
    for (const node of nodes.values()) {
      node.from = node.from.filter(id => nodes.has(id) && node.id !== id);
      for (const id of node.from) nodes.get(id)!.to.push(node.id);
    }
  }
  return { nodes, history, numbers };
}
