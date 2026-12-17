import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initOpenCascade from '../../vendor/toubkal/node_modules/opencascade.js/dist/node.js';
import {
  CadApplicationImpl,
  OpenCascadePartRuntime,
  PlaneGCSSketchSolverRuntime,
  SolvedSketchPartRuntimeAdapter,
  parseCadDocument,
  serializeCadDocument,
} from '../../src';

interface Expected {
  volume: number;
  bounds: number[];
  featureCount: number;
  sketches: Array<{ name: string; support: string; entities: number; constraints: number; dimensions: number }>;
  constraints: number;
  dimensions: Array<{ name?: string; value: number; driving: boolean }>;
  features: Array<{ type: string; name: string; sketchIndex: number; distance: unknown }>;
  bodies: Array<{ name: string; visible: boolean }>;
  stableReferences: number;
}
const PRESETS: Record<string, Expected> = {
  first: {
    volume: 24000, bounds: [-30, -20, 0, 30, 20, 10], featureCount: 1,
    sketches: [{ name: 'Эскиз 1', support: 'XY', entities: 4, constraints: 8, dimensions: 2 }],
    constraints: 8,
    dimensions: [{ name: 'width', value: 60, driving: true }, { name: 'height', value: 40, driving: true }],
    features: [{ type: 'extrude', name: 'Элемент выдавливания 1', sketchIndex: 0, distance: 10 }],
    bodies: [{ name: 'Тело 1', visible: true }],
    stableReferences: 0,
  },
  union: {
    volume: 32000, bounds: [-30, -20, 0, 30, 20, 30], featureCount: 2,
    sketches: [
      { name: 'Эскиз 1', support: 'XY', entities: 4, constraints: 8, dimensions: 2 },
      { name: 'Эскиз 2', support: 'XY', entities: 4, constraints: 8, dimensions: 2 },
    ],
    constraints: 16,
    dimensions: [
      { name: 'width', value: 60, driving: true }, { name: 'height', value: 40, driving: true },
      { name: 'width', value: 20, driving: true }, { name: 'height', value: 20, driving: true },
    ],
    features: [
      { type: 'extrude', name: 'Элемент выдавливания 1', sketchIndex: 0, distance: 10 },
      { type: 'extrude', name: 'Элемент выдавливания 2', sketchIndex: 1, distance: 30 },
    ],
    bodies: [{ name: 'Тело 1', visible: true }],
    stableReferences: 0,
  },
};
const input = JSON.parse(readFileSync(process.argv[2], 'utf8')) as {
  cases: Array<{ name: string; document: unknown; expect?: string }>;
};
const oc = await initOpenCascade();
const results = [];
const near = (a: number, b: number, eps: number) => Math.abs(a - b) <= eps;
for (const item of input.cases) {
  const parsed = parseCadDocument(JSON.stringify(item.document));
  const raw = serializeCadDocument(parsed);
  const core = new OpenCascadePartRuntime(oc);
  const app = new CadApplicationImpl(
    parseCadDocument(raw),
    new SolvedSketchPartRuntimeAdapter(core, new PlaneGCSSketchSolverRuntime()),
  );
  const rebuilt = await app.execute({ id: 'document.rebuild', payload: {} });
  if (!rebuilt.ok) throw new Error(`${item.name}: ${rebuilt.error?.message ?? 'rebuild failed'}`);
  const analysis = core.getLastAnalysis();
  if (!analysis) throw new Error(`${item.name}: no OpenCascade analysis`);
  const document = app.getDocument();
  if (document.kind !== 'part') throw new Error(`${item.name}: not a Part document`);
  const ids = [
    ...document.sketches.flatMap(s => [s.id, ...s.entities.map(e => e.id)]),
    ...document.constraints.map(c => c.id),
    ...document.dimensions.map(d => d.id),
    ...document.features.map(f => f.id),
    ...document.bodies.map(b => b.id),
    ...document.stableReferences.map(r => r.id),
  ];
  const bounds = [analysis.bounds.minX, analysis.bounds.minY, analysis.bounds.minZ,
    analysis.bounds.maxX, analysis.bounds.maxY, analysis.bounds.maxZ];
  const actual = {
    sketches: document.sketches.map(s => ({
      name: s.name, support: s.support, entities: s.entities.length,
      constraints: s.constraintIds.length, dimensions: s.dimensionIds.length,
    })),
    constraints: document.constraints.length,
    dimensions: document.dimensions.map(d => ({ name: d.name, value: d.value, driving: d.driving })),
    features: document.features.map(f => ({
      type: f.type, name: f.name, sketchIndex: document.sketches.findIndex(s => s.id === f.parameters.sketchId),
      distance: f.parameters.distance,
    })),
    bodies: document.bodies.map(b => ({ name: b.name, visible: b.visible })),
    stableReferences: document.stableReferences.length,
    uniqueIds: new Set(ids).size === ids.length,
    cleanSerialization: !/TopoDS|window\.oc/.test(raw),
  };
  assert.equal(actual.uniqueIds, true, `${item.name}: duplicate ids`);
  assert.equal(actual.cleanSerialization, true, `${item.name}: serialization leaked kernel data`);
  if (item.expect) {
    const e = PRESETS[item.expect];
    if (!e) throw new Error(`${item.name}: unknown expectation ${item.expect}`);
    assert.ok(near(analysis.volume, e.volume, 1e-3), `${item.name}: volume ${analysis.volume} != ${e.volume}`);
    bounds.forEach((value, index) => assert.ok(near(value, e.bounds[index], 1e-4), `${item.name}: bounds[${index}] ${value} != ${e.bounds[index]}`));
    assert.equal(analysis.featureCount, e.featureCount, `${item.name}: featureCount`);
    assert.deepEqual({ ...actual, uniqueIds: undefined, cleanSerialization: undefined },
      { sketches: e.sketches, constraints: e.constraints, dimensions: e.dimensions, features: e.features,
        bodies: e.bodies, stableReferences: e.stableReferences, uniqueIds: undefined, cleanSerialization: undefined },
      `${item.name}: document structure`);
  }
  results.push({ name: item.name, volume: analysis.volume, bounds, featureCount: analysis.featureCount,
    uniqueIds: actual.uniqueIds, cleanSerialization: actual.cleanSerialization });
  app.dispose();
}
console.log(JSON.stringify({ results }));
