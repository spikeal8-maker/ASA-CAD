import assert from 'node:assert/strict';
import initOpenCascade from '../../vendor/toubkal/node_modules/opencascade.js/dist/node.js';
import {
  CadApplicationImpl,
  OpenCascadePartRuntime,
  PlaneGCSSketchSolverRuntime,
  SolvedSketchPartRuntimeAdapter,
  createEmptyCadDocument,
  parseCadDocument,
  serializeCadDocument,
  type CadDimensionId,
  type CadFeatureId,
  type CadPlaneName,
  type CadSketchEntityId,
  type CadSketchId,
  type CadStableReferenceId,
} from '../../src';

// K1: Sketch solver -> one profile analysis -> OpenCascade, on every origin plane.
console.log('\nASA-CAD K1 kernel profiles through CadApplication + PlaneGCS + OpenCascade');
const oc = await initOpenCascade();
const EPS = 1e-6;

type P = readonly [number, number];
type Bounds = [number, number, number, number, number, number];

function near(actual: number, expected: number, tolerance: number, label: string) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: ${actual} != ${expected}`);
}

async function part(title: string) {
  const core = new OpenCascadePartRuntime(oc);
  const app = new CadApplicationImpl(
    createEmptyCadDocument('part', { title }),
    new SolvedSketchPartRuntimeAdapter(core, new PlaneGCSSketchSolverRuntime()),
  );
  const run = async (command: Parameters<typeof app.execute>[0]) => {
    const result = await app.execute(command);
    assert.equal(result.ok, true, `${command.id}: ${result.error?.message}`);
    return result.createdIds ?? [];
  };
  const sketch = async (support: CadPlaneName | CadStableReferenceId) =>
    (await run({ id: 'sketch.create', payload: { support } }))[0] as CadSketchId;
  const polygon = async (sketchId: CadSketchId, points: P[]) => {
    for (let i = 0; i < points.length; i += 1) {
      await run({ id: 'sketch.line', payload: { sketchId, from: points[i], to: points[(i + 1) % points.length] } });
    }
  };
  const rebuild = async () => {
    const result = await app.execute({ id: 'document.rebuild', payload: {} });
    return result;
  };
  const analysis = async () => {
    const result = await rebuild();
    assert.equal(result.ok, true, result.error?.message);
    const value = core.getLastAnalysis();
    assert.ok(value);
    return value;
  };
  const assertBounds = (bounds: { minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number }, expected: Bounds, label: string) => {
    const actual = [bounds.minX, bounds.minY, bounds.minZ, bounds.maxX, bounds.maxY, bounds.maxZ];
    actual.forEach((value, index) => near(value, expected[index], 1e-4, `${label}[${index}]`));
  };
  return { app, run, sketch, polygon, rebuild, analysis, assertBounds, dispose: () => app.dispose() };
}

{
  const p = await part('L-контур');
  const s = await p.sketch('XY');
  await p.polygon(s, [[0, 0], [40, 0], [40, 10], [10, 10], [10, 30], [0, 30]]);
  await p.run({ id: 'feature.extrude', payload: { sketchId: s, distance: 10 } });
  const a = await p.analysis();
  near(a.volume, 6000, 1e-3, 'L volume');
  p.assertBounds(a.bounds, [0, 0, 0, 40, 30, 10], 'L bounds');
  console.log('  ✓ closed line contour (L-shape) on XY extrudes from solved geometry');
  p.dispose();
}

for (const [plane, expected] of [
  ['XZ', [-30, -10, -20, 30, 0, 20]],
  ['YZ', [0, -30, -20, 10, 30, 20]],
] as const) {
  const p = await part(`Прямоугольник ${plane}`);
  const s = await p.sketch(plane);
  await p.run({ id: 'sketch.rectangle', payload: { sketchId: s, origin: [-30, -20], width: 60, height: 40 } });
  await p.run({ id: 'feature.extrude', payload: { sketchId: s, distance: 10 } });
  const a = await p.analysis();
  near(a.volume, 24000, 1e-3, `${plane} volume`);
  p.assertBounds(a.bounds, expected as Bounds, `${plane} bounds`);
  console.log(`  ✓ rectangle on ${plane} extrudes along the shared frame normal`);
  p.dispose();
}

{
  const p = await part('Окружность');
  const s = await p.sketch('XY');
  await p.run({ id: 'sketch.circle', payload: { sketchId: s, center: [5, 5], diameter: 20 } });
  await p.run({ id: 'feature.extrude', payload: { sketchId: s, distance: 5, symmetric: true } });
  const a = await p.analysis();
  near(a.volume, Math.PI * 100 * 5, 1e-2, 'cylinder volume');
  p.assertBounds(a.bounds, [-5, -5, -2.5, 15, 15, 2.5], 'cylinder bounds');
  console.log('  ✓ circle profile → cylinder (symmetric extrude)');
  p.dispose();
}

{
  const p = await part('Паз');
  const s = await p.sketch('XY');
  await p.run({ id: 'sketch.line', payload: { sketchId: s, from: [0, -5], to: [20, -5] } });
  await p.run({ id: 'sketch.arc', payload: { sketchId: s, center: [20, 0], start: [20, -5], end: [20, 5] } });
  await p.run({ id: 'sketch.line', payload: { sketchId: s, from: [20, 5], to: [0, 5] } });
  await p.run({ id: 'sketch.arc', payload: { sketchId: s, center: [0, 0], start: [0, 5], end: [0, -5] } });
  await p.run({ id: 'feature.extrude', payload: { sketchId: s, distance: 4, reverse: true } });
  const a = await p.analysis();
  near(a.volume, (200 + Math.PI * 25) * 4, 1e-2, 'slot volume');
  p.assertBounds(a.bounds, [-5, -5, -4, 25, 5, 0], 'slot bounds');
  console.log('  ✓ lines + arcs contour (slot) → exact B-Rep arcs, reverse direction');
  p.dispose();
}

{
  const p = await part('Пластина с отверстием');
  const s = await p.sketch('XY');
  await p.run({ id: 'sketch.rectangle', payload: { sketchId: s, origin: [-30, -20], width: 60, height: 40 } });
  await p.run({ id: 'sketch.circle', payload: { sketchId: s, center: [0, 0], diameter: 12 } });
  await p.run({ id: 'feature.extrude', payload: { sketchId: s, distance: 10 } });
  const a = await p.analysis();
  near(a.volume, (2400 - Math.PI * 36) * 10, 1e-2, 'plate volume');
  console.log('  ✓ outer contour + inner circle → plate with a through hole');

  const [extrudeId] = p.app.getDocument().kind === 'part'
    ? (p.app.getDocument() as { features: Array<{ id: CadFeatureId }> }).features.map((item) => item.id)
    : [];
  const top = await p.app.captureReference({ kind: 'face', sourceFeatureId: extrudeId, point: [20, 10, 10], semanticRole: 'top-face' });
  const s2 = await p.sketch(top);
  await p.polygon(s2, [[15, 5], [25, 5], [25, 15], [15, 15]]);
  await p.run({ id: 'feature.cutExtrude', payload: { sketchId: s2, end: 'blind', distance: 4 } });
  const cut = await p.analysis();
  near(cut.volume, (2400 - Math.PI * 36) * 10 - 10 * 10 * 4, 1e-2, 'blind square pocket volume');
  console.log('  ✓ square blind pocket on a captured top face cuts against the outward normal');
  p.dispose();
}

{
  // #323: the wall is drawn off-centre, then dimensioned after both solids and the bore exist.
  const p = await part('Кронштейн');
  const base = await p.sketch('XY');
  await p.run({ id: 'sketch.rectangle', payload: { sketchId: base, origin: [-50, -20], width: 100, height: 40 } });
  const [baseId] = await p.run({ id: 'feature.extrude', payload: { sketchId: base, distance: 10 } });
  const top = await p.app.captureReference({
    kind: 'face', sourceFeatureId: baseId as CadFeatureId, point: [0, 0, 10], semanticRole: 'top-face',
  });
  const wall = await p.sketch(top);
  const [edge] = await p.run({ id: 'sketch.rectangle', payload: { sketchId: wall, origin: [-29, -13], width: 8, height: 26 } });
  await p.run({ id: 'feature.extrude', payload: { sketchId: wall, distance: 24 } });
  const bore = await p.sketch('XY');
  await p.run({ id: 'sketch.circle', payload: { sketchId: bore, center: [0, 0], diameter: 10 } });
  await p.run({ id: 'feature.cutExtrude', payload: { sketchId: bore, end: 'through-all' } });
  const checkWall = async (width: number) => {
    const result = await p.analysis();
    near(result.volume, (100 * 40 - Math.PI * 25) * 10 + width * 26 * 24, 1e-3, 'bracket volume');
    p.assertBounds(result.bounds, [-50, -20, 0, 50, 20, 34], 'bracket bounds');
  };
  await checkWall(8);
  const [dimension] = await p.run({
    id: 'dimension.linear', payload: { sketchId: wall, entityIds: [edge as CadSketchEntityId], value: 12 },
  });
  await checkWall(12);
  for (const value of [20, 12]) {
    await p.run({ id: 'part.dimension.setValue', payload: { dimensionId: dimension as CadDimensionId, value } });
    await checkWall(value);
  }
  const saved = serializeCadDocument(p.app.getDocument());
  await p.app.replaceDocument(parseCadDocument(saved));
  await checkWall(12);
  assert.equal(serializeCadDocument(p.app.getDocument()), saved);
  console.log('  ✓ bracket wall stays closed after 8 → 12 → 20 → 12 and reopen');
  p.dispose();
}

{
  // A second extrude on a captured face unions onto the existing body
  // (flanged bushing: flange Ø90x10 + boss Ø60x30 = one body, not a replace).
  const p = await part('Фланцевая втулка');
  const s1 = await p.sketch('XY');
  await p.run({ id: 'sketch.circle', payload: { sketchId: s1, center: [0, 0], diameter: 90 } });
  await p.run({ id: 'feature.extrude', payload: { sketchId: s1, distance: 10 } });
  const [flangeId] = p.app.getDocument().kind === 'part'
    ? (p.app.getDocument() as { features: Array<{ id: CadFeatureId }> }).features.map((item) => item.id)
    : [];
  const top = await p.app.captureReference({ kind: 'face', sourceFeatureId: flangeId, point: [0, 0, 10], semanticRole: 'top-face' });
  const s2 = await p.sketch(top);
  await p.run({ id: 'sketch.circle', payload: { sketchId: s2, center: [0, 0], diameter: 60 } });
  await p.run({ id: 'feature.extrude', payload: { sketchId: s2, distance: 30 } });
  const a = await p.analysis();
  near(a.volume, Math.PI * (45 * 45 * 10 + 30 * 30 * 30), 1e-2, 'flanged bushing volume');
  p.assertBounds(a.bounds, [-45, -45, 0, 45, 45, 40], 'flanged bushing bounds');
  const doc = p.app.getDocument();
  if (doc.kind === 'part') {
    assert.equal(doc.features.length, 2, 'two extrude features');
    assert.equal(doc.bodies.length, 1, 'union keeps a single body');
  }
  console.log('  ✓ second extrude on a captured face unions into one body (flanged bushing)');
  p.dispose();
}

{
  const p = await part('Открытый контур');
  const s = await p.sketch('XY');
  await p.run({ id: 'sketch.line', payload: { sketchId: s, from: [0, 0], to: [10, 0] } });
  await p.run({ id: 'sketch.line', payload: { sketchId: s, from: [10, 0], to: [10, 10] } });
  await p.run({ id: 'feature.extrude', payload: { sketchId: s, distance: 5 } });
  const result = await p.rebuild();
  assert.equal(result.ok, false, 'open contour must not build a body');
  assert.match(result.error?.message ?? JSON.stringify(result), /контур не замкнут/);
  console.log('  ✓ open contour fails closed with the same reason the UI shows');
  p.dispose();
}

void EPS;
console.log('ASA-CAD K1 kernel profiles PASS');
