import assert from 'node:assert/strict';
import { measureSketchEntities, solveMeasuredSketch } from '../../src/application/SketchMeasurements';
import { lineAngleDegrees } from '../../src/application/SketchMeasurementGeometry';
import { createEmptyCadDocument, type CadPartDocument } from '../../src/contracts/document';
import type { CadSketchEntityId, CadSketchId } from '../../src/contracts/ids';
import type { CadMeasurementResult } from '../../src/contracts/measurement';
import type { CadSketchSolverAdapter } from '../../src/contracts/sketchSolver';
import { OpenCascadeMeasurementAdapter } from '../../src/runtime/OpenCascadeMeasurementAdapter';
import { BrowserPartRuntimeAdapter } from '../../src/browser/BrowserPartRuntimeAdapter';

const SKETCH_ID = 'sketch_1' as CadSketchId;
const near = (actual: number, expected: number, tolerance = 1e-6, label = 'value') => {
  assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance, `${label}: ${actual} != ${expected}`);
};
const line = (id: string, from: [number, number], to: [number, number]) => ({ id, type: 'line', data: { from, to } });
const circle = (id: string, center: [number, number], diameter: number) => ({ id, type: 'circle', data: { center, diameter } });
const arc = (id: string, center: [number, number], radius: number, startAngle: number, endAngle: number) =>
  ({ id, type: 'arc', data: { center, radius, startAngle, endAngle } });

function sketchDoc(entities: ReturnType<typeof line | typeof circle | typeof arc>[]): CadPartDocument {
  const doc = createEmptyCadDocument('part', { title: 'unit' });
  doc.sketches.push({
    id: SKETCH_ID, name: 'Эскиз 1', support: 'XY',
    entities: entities as CadPartDocument['sketches'][number]['entities'],
    constraintIds: [], dimensionIds: [],
  });
  return doc;
}

function measure(doc: CadPartDocument, ids: string[]) {
  return measureSketchEntities(doc, {
    kind: 'sketch-entities', sketchId: SKETCH_ID, entityIds: ids as CadSketchEntityId[],
  });
}

function geometryEdges() {
  const lc = measure(sketchDoc([line('l', [0, 0], [20, 0]), circle('c', [10, 10], 12)]), ['l', 'c']);
  near(lc.pair!.minDistance, 4, 1e-9, 'line-circle gap');
  const lcHit = measure(sketchDoc([line('l', [0, 0], [20, 0]), circle('c', [10, 4], 12)]), ['l', 'c']);
  near(lcHit.pair!.minDistance, 0, 1e-9, 'line-circle intersection');

  const la = measure(sketchDoc([
    line('l', [0, 0], [20, 0]), arc('a', [10, 10], 6, Math.PI, 2 * Math.PI),
  ]), ['l', 'a']);
  near(la.pair!.minDistance, 4, 1e-9, 'line-arc gap');
  const laHit = measure(sketchDoc([
    line('l', [0, 0], [20, 0]), arc('a', [10, 3], 6, Math.PI, 2 * Math.PI),
  ]), ['l', 'a']);
  near(laHit.pair!.minDistance, 0, 1e-9, 'line-arc intersection');

  const aa = measure(sketchDoc([
    arc('a', [0, 0], 5, 0, Math.PI / 2), arc('b', [0, 0], 8, 0, Math.PI / 2),
  ]), ['a', 'b']);
  near(aa.pair!.minDistance, 3, 1e-9, 'concentric arcs gap');
  const aaFar = measure(sketchDoc([
    arc('a', [0, 0], 5, 0, Math.PI / 2), arc('b', [20, 0], 5, 0, Math.PI / 2),
  ]), ['a', 'b']);
  near(aaFar.pair!.minDistance, Math.hypot(20, 5) - 5, 1e-9, 'separated arcs gap');
  const aaHit = measure(sketchDoc([
    arc('a', [0, 0], 5, 0, Math.PI / 2), arc('b', [6, 0], 5, Math.PI / 2, Math.PI),
  ]), ['a', 'b']);
  near(aaHit.pair!.minDistance, 0, 1e-9, 'arc-arc intersection');

  const overlap = measure(sketchDoc([
    line('a', [0, 0], [10, 0]), line('b', [5, 0], [15, 0]),
  ]), ['a', 'b']);
  near(overlap.pair!.minDistance, 0, 1e-9, 'collinear overlap');
  near(overlap.pair!.angleDegrees!, 0, 1e-9, 'collinear angle');
  const parallel = measure(sketchDoc([
    line('a', [0, 0], [10, 0]), line('b', [0, 7], [10, 7]),
  ]), ['a', 'b']);
  near(parallel.pair!.minDistance, 7, 1e-9, 'parallel distance');
  near(parallel.pair!.angleDegrees!, 0, 1e-9, 'parallel angle');
  const perpendicular = measure(sketchDoc([
    line('a', [0, 0], [10, 0]), line('b', [0, 0], [0, 10]),
  ]), ['a', 'b']);
  near(perpendicular.pair!.angleDegrees!, 90, 1e-9, 'perpendicular angle');
  const lineCirclePair = measure(sketchDoc([line('a', [0, 0], [10, 0]), circle('c', [0, 5], 4)]), ['a', 'c']);
  assert.equal('angleDegrees' in lineCirclePair.pair!, false, 'non-line pair must omit angle');
  assert.equal(lineAngleDegrees(line('z', [0, 0], [0, 0]) as never, line('a', [0, 0], [1, 0]) as never), undefined);
  assert.equal(lineAngleDegrees(
    line('n', [NaN, 0], [1, 0]) as never, line('a', [0, 0], [1, 0]) as never,
  ), undefined);
}

function degenerateInputs() {
  assert.throws(() => measure(sketchDoc([line('bad', [0, 0], [0, 0])]), ['bad']), /нулевую длину/);
  assert.throws(() => measure(sketchDoc([line('bad', [NaN, 0], [1, 0])]), ['bad']), /конечными/);
  assert.throws(() => measure(sketchDoc([circle('bad', [0, 0], 0)]), ['bad']), /диаметр/);
  assert.throws(() => measure(sketchDoc([circle('bad', [0, 0], NaN)]), ['bad']), /диаметр/);
  assert.throws(() => measure(sketchDoc([arc('bad', [0, 0], 0, 0, 1)]), ['bad']), /радиус/);
  assert.throws(() => measure(sketchDoc([arc('bad', [0, 0], 5, NaN, 1)]), ['bad']), /углы/);
  assert.throws(() => measure(sketchDoc([arc('bad', [0, 0], 5, 1, 1)]), ['bad']), /угол/);
  assert.throws(() => measure(sketchDoc([arc('bad', [0, 0], 5, 1, 0)]), ['bad']), /угол/);
  assert.throws(() => measure(sketchDoc([arc('bad', [0, 0], 5, 0, Math.PI * 2)]), ['bad']), /угол/);
  const validPair = measure(sketchDoc([
    line('a', [0, 0], [10, 0]), line('b', [10, 0], [10, 10]),
  ]), ['a', 'b']);
  assert.equal(validPair.pair!.angleDegrees, 90);
}

function profileFallback() {
  const open = measure(sketchDoc([
    line('a', [0, 0], [60, 0]), line('b', [60, 0], [60, 40]), line('c', [60, 40], [0, 40]),
  ]), ['a', 'b']);
  assert.equal(open.profileArea, undefined, 'open sketch has no closed profile area');
  const multi = measure(sketchDoc([
    circle('c1', [0, 0], 10), circle('c2', [30, 0], 10),
  ]), ['c1']);
  assert.equal(multi.profileArea, undefined, 'multi-outer sketch omits ambiguous profile area');
  near(multi.entities[0].area!, Math.PI * 25, 1e-9, 'circle area');
  const closed = measure(sketchDoc([
    line('a', [-30, -20], [30, -20]), line('b', [30, -20], [30, 20]),
    line('c', [30, 20], [-30, 20]), line('d', [-30, 20], [-30, -20]),
  ]), []);
  near(closed.profileArea!, 2400, 1e-9, 'closed rectangle profile area');
}

async function solvedMeasurement() {
  const doc = sketchDoc([
    line('a', [-30, -20], [30, -20]), line('b', [30, -20], [30, 20]),
    line('c', [30, 20], [-30, 20]), line('d', [-30, 20], [-30, -20]),
  ]);
  doc.dimensions.push({ id: 'dim_1' as never, type: 'linear', entityIds: ['a' as never], value: 80, driving: true } as never);
  const solvedEntities = [
    line('a', [-40, -20], [40, -20]), line('b', [40, -20], [40, 20]),
    line('c', [40, 20], [-40, 20]), line('d', [-40, 20], [-40, -20]),
  ];
  const solver: CadSketchSolverAdapter = {
    init: async () => {},
    dispose: () => {},
    solve: () => ({
      ok: true, converged: true, residual: 0, iterations: 1, degreesOfFreedom: 0,
      entities: solvedEntities as never, diagnostics: [],
    }),
  };
  const solved = await solveMeasuredSketch(doc, SKETCH_ID, solver);
  const result = measureSketchEntities(solved, {
    kind: 'sketch-entities', sketchId: SKETCH_ID, entityIds: ['a' as CadSketchEntityId],
  });
  near(result.entities[0].length!, 80, 1e-9, 'dimension-driven solved length');
  near(result.profileArea!, 3200, 1e-9, 'dimension-driven solved profile area');
  near(doc.sketches[0].entities[0].data.from[0], -30, 1e-9, 'persisted geometry unchanged');
  const adapter = new OpenCascadeMeasurementAdapter(null, {
    solveSketch: (source, id) => solveMeasuredSketch(source, id, solver),
  });
  const viaAdapter = await adapter.measure(doc, {
    kind: 'sketch-entities', sketchId: SKETCH_ID, entityIds: ['a' as CadSketchEntityId],
  });
  assert.equal(viaAdapter.kind, 'sketch-entities');
  near((viaAdapter as Extract<CadMeasurementResult, { kind: 'sketch-entities' }>).entities[0].length!, 80);
}

function partWithVolume(volume: number): CadPartDocument {
  const doc = createEmptyCadDocument('part', { title: 'runtime' });
  doc.metadata.testVolume = volume;
  doc.sketches.push({
    id: SKETCH_ID, name: 'Эскиз 1', support: 'XY', entities: [line('a', [-30, -20], [30, -20])] as never,
    constraintIds: [], dimensionIds: [],
  });
  doc.features.push({
    id: 'feature_1' as never, type: 'extrude', name: 'Extrude', suppressed: false,
    parameters: { sketchId: SKETCH_ID, distance: 10 }, inputReferences: [],
  });
  return doc;
}

async function runtimeOwnership() {
  let calls = 0;
  let analysis: { bounds: Record<string, number>; volume: number; featureCount: number; runtimeRevision: number } | null = null;
  let hold = false;
  let release: (() => void) | null = null;
  const superseded = () => ({
    ok: false as const,
    diagnostics: [{ severity: 'error' as const, code: 'CAD_RUNTIME_SUPERSEDED', message: 'CAD runtime request superseded' }],
  });
  const runtime = {
    async recompute(document: Readonly<CadPartDocument>, ownership?: { isCurrent(): boolean }) {
      calls += 1;
      if (hold) {
        hold = false;
        await new Promise<void>(resolve => { release = resolve; });
      }
      if (ownership && !ownership.isCurrent()) return superseded();
      if (document.metadata.fail === true) {
        return { ok: false, diagnostics: [{ severity: 'error', code: 'FAKE_FAIL', message: 'fake rebuild failed' }] };
      }
      analysis = {
        bounds: { minX: -30, minY: -20, minZ: 0, maxX: 30, maxY: 20, maxZ: 10 },
        volume: Number(document.metadata.testVolume ?? 24000), featureCount: 1, runtimeRevision: calls,
      };
      return { ok: true, diagnostics: [], runtimeRevision: `occ-${calls}` };
    },
    async captureReference() { throw new Error('not used'); },
    dispose() {},
    getLastAnalysis() { return analysis; },
  };
  const loaded = {
    runtime,
    render: {
      getRenderModel: () => ({
        runtimeRevision: `occ-${calls}`,
        bounds: { minX: -30, minY: -20, minZ: 0, maxX: 30, maxY: 20, maxZ: 10 },
        meshes: [],
      }),
    },
  };
  const loader = {
    load: async () => loaded, getIfReady: () => loaded,
    getState: () => ({ status: 'ready' }), reset: () => {},
  };
  const adapter = new BrowserPartRuntimeAdapter(loader as never);
  try {
    const doc = partWithVolume(24000);
    const rebuilt = await adapter.recompute(doc);
    assert.equal(rebuilt.ok, true);
    assert.equal(calls, 1, 'initial rebuild recomputes OCC once');
    assert.ok(adapter.getRenderModel(doc), 'accepted render exists');
    const cached = await adapter.measure(doc, { kind: 'model-summary' });
    assert.equal(cached.kind, 'model-summary');
    near(cached.volume, 24000, 1e-9, 'cached model volume');
    assert.equal(calls, 1, 'matching document measurement reuses accepted analysis');
    await adapter.measure(doc, { kind: 'model-summary' });
    assert.equal(calls, 1, 'unrelated repeated measurement does not recompute');

    const dirty = partWithVolume(32000);
    const measuredDirty = await adapter.measure(dirty, { kind: 'model-summary' });
    near(measuredDirty.volume, 32000, 1e-9, 'dirty document measurement');
    assert.equal(calls, 2, 'changed document measurement recomputes under ownership');
    assert.ok(adapter.getRenderModel(doc), 'measurement keeps accepted render for old document');
    assert.equal(adapter.getRenderModel(doc, { deflection: 0.2 }), null,
      'stale accepted render never re-tessellates from mismatching core cache');

    const failed = partWithVolume(1);
    failed.metadata.fail = true;
    await assert.rejects(() => adapter.measure(failed, { kind: 'model-summary' }), /fake rebuild failed/);
    assert.ok(adapter.getRenderModel(doc), 'failed read-only measurement keeps accepted render');

    const held = partWithVolume(41000);
    const callsBeforeHold = calls;
    release = null;
    hold = true;
    const measuring = adapter.measure(held, { kind: 'model-summary' });
    for (let turn = 0; turn < 30 && !release; turn++) await Promise.resolve();
    assert.ok(release, 'measurement reached the controlled kernel gate');
    const next = partWithVolume(48000);
    const rebuiltNext = await adapter.recompute(next);
    assert.equal(rebuiltNext.ok, true, 'modeling rebuild must progress while measurement is pending');
    assert.equal(calls, callsBeforeHold + 2, 'measurement and rebuild each entered runtime once');
    release!();
    await assert.rejects(() => measuring, /superseded/i);
    const finalModel = adapter.measure(next, { kind: 'model-summary' });
    near((await finalModel).volume, 48000, 1e-9, 'rebuilt model volume');
    assert.ok(adapter.getRenderModel(next), 'accepted render survives concurrent measurement/rebuild');

    const waitingDoc = partWithVolume(52000);
    const callsBeforeApp = calls;
    release = null;
    hold = true;
    const appBuild = adapter.recompute(waitingDoc);
    for (let turn = 0; turn < 30 && !release; turn++) await Promise.resolve();
    assert.ok(release, 'application rebuild reached the controlled kernel gate');
    const during = adapter.measure(waitingDoc, { kind: 'model-summary' });
    for (let turn = 0; turn < 10; turn++) await Promise.resolve();
    assert.equal(calls, callsBeforeApp + 1, 'measurement must not call kernel while app operation is pending');
    release!();
    assert.equal((await appBuild).ok, true, 'pending app rebuild was not superseded by measurement');
    near((await during).volume, 52000, 1e-9, 'measurement reuses analysis accepted after app settles');
    assert.equal(calls, callsBeforeApp + 1, 'measured document reused accepted analysis');
    assert.ok(adapter.getRenderModel(waitingDoc), 'accepted render exists after waiting measurement');
  } finally {
    adapter.dispose();
  }
}

geometryEdges();
degenerateInputs();
profileFallback();
await solvedMeasurement();
await runtimeOwnership();
console.log('Fusion Measure geometry/ownership unit PASS');
