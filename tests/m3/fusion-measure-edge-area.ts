import assert from 'node:assert/strict';
import initOpenCascade from '../../vendor/toubkal/node_modules/opencascade.js/dist/node.js';
import {
  CadApplicationImpl,
  CadSolidMeasurementError,
  OpenCascadeMeasurementAdapter,
  OpenCascadePartRuntime,
  PlaneGCSSketchSolverRuntime,
  SolvedSketchPartRuntimeAdapter,
  createEmptyCadDocument,
  serializeCadDocument,
  type CadDocument,
  type CadFeatureId,
  type CadMeasurementRequest,
  type CadMeasurementResult,
  type CadSketchId,
} from '../../src';

const oc = await initOpenCascade();
const near = (actual: number, expected: number, label: string, tolerance = 1e-4) =>
  assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance, `${label}: ${actual} != ${expected}`);

function createApp(document: CadDocument = createEmptyCadDocument('part', { title: 'measure-edge-area' })) {
  const core = new OpenCascadePartRuntime(oc);
  const runtime = new SolvedSketchPartRuntimeAdapter(core, new PlaneGCSSketchSolverRuntime());
  const app = new CadApplicationImpl(document, runtime);
  const adapter = new OpenCascadeMeasurementAdapter({
    recompute: source => runtime.recompute(source),
    getLastAnalysis: () => runtime.getLastAnalysis(),
    getLastShape: () => runtime.getMeasurementShape(),
  });
  return { core, runtime, app, adapter };
}

async function run(app: CadApplicationImpl, id: string, payload: Record<string, unknown>) {
  const result = await app.execute({ id, payload } as Parameters<CadApplicationImpl['execute']>[0]);
  assert.equal(result.ok, true, `${id}: ${result.error?.message}`);
  return result.createdIds ?? [];
}

async function rebuild(app: CadApplicationImpl) {
  await run(app, 'document.rebuild', {});
}

async function measure(adapter: OpenCascadeMeasurementAdapter, doc: Readonly<CadDocument>, request: CadMeasurementRequest) {
  return adapter.measure(doc, request);
}

async function expectFailure(
  promise: Promise<CadMeasurementResult>,
  code: string,
  pattern: RegExp,
): Promise<CadSolidMeasurementError> {
  let captured: unknown = null;
  try {
    await promise;
  } catch (error) {
    captured = error;
  }
  assert.ok(captured instanceof CadSolidMeasurementError, `expected CadSolidMeasurementError, got ${String(captured)}`);
  assert.equal(captured.name, 'CadSolidMeasurementError');
  assert.equal(captured.code, code);
  assert.match(captured.message, pattern);
  return captured;
}

async function plate(app: CadApplicationImpl) {
  const [sketchId] = await run(app, 'sketch.create', { support: 'XY' }) as CadSketchId[];
  await run(app, 'sketch.rectangle', { sketchId, origin: [-30, -20], width: 60, height: 40 });
  const [extrudeId] = await run(app, 'feature.extrude', { sketchId, distance: 10 }) as CadFeatureId[];
  return { sketchId, extrudeId };
}

async function boxMeasurements() {
  const { app, adapter, core } = createApp();
  try {
    await plate(app);
    await rebuild(app);
    const doc = app.getDocument();
    const before = serializeCadDocument(doc);

    const longEdge = await measure(adapter, doc, { kind: 'solid-edge', point: [0, -20, 0] });
    assert.equal(longEdge.kind, 'solid-edge');
    if (longEdge.kind !== 'solid-edge') throw new Error('unreachable');
    near(longEdge.length, 60, 'box bottom long edge');
    assert.equal(longEdge.curve, 'line');
    assert.equal(longEdge.signature.kind, 'edge');
    assert.deepEqual(longEdge.signature.mid.map(value => Math.round(value * 1e6) / 1e6 + 0), [0, -20, 0]);

    const shortEdge = await measure(adapter, doc, { kind: 'solid-edge', point: [30, -20, 5] });
    assert.equal(shortEdge.kind, 'solid-edge');
    if (shortEdge.kind !== 'solid-edge') throw new Error('unreachable');
    near(shortEdge.length, 10, 'box vertical edge');

    const edgeResolved = await measure(adapter, doc, { kind: 'solid-edge', signature: longEdge.signature });
    assert.equal(edgeResolved.kind, 'solid-edge');
    if (edgeResolved.kind !== 'solid-edge') throw new Error('unreachable');
    near(edgeResolved.length, 60, 'box edge signature resolves');
    assert.deepEqual(edgeResolved.signature, longEdge.signature);

    const topFace = await measure(adapter, doc, { kind: 'solid-face', point: [0, 0, 10] });
    assert.equal(topFace.kind, 'solid-face');
    if (topFace.kind !== 'solid-face') throw new Error('unreachable');
    near(topFace.area, 2400, 'box top face area');
    assert.equal(topFace.surf, 'plane');
    assert.deepEqual(topFace.signature.centroid.map(value => Math.round(value * 1e6) / 1e6 + 0), [0, 0, 10]);

    const sideFace = await measure(adapter, doc, { kind: 'solid-face', point: [0, 20, 5] });
    assert.equal(sideFace.kind, 'solid-face');
    if (sideFace.kind !== 'solid-face') throw new Error('unreachable');
    near(sideFace.area, 600, 'box side face area');
    const otherSide = await measure(adapter, doc, { kind: 'solid-face', point: [30, 0, 5] });
    assert.equal(otherSide.kind, 'solid-face');
    if (otherSide.kind !== 'solid-face') throw new Error('unreachable');
    near(otherSide.area, 400, 'box narrow side face area');

    const faceResolved = await measure(adapter, doc, { kind: 'solid-face', signature: topFace.signature });
    assert.equal(faceResolved.kind, 'solid-face');
    if (faceResolved.kind !== 'solid-face') throw new Error('unreachable');
    near(faceResolved.area, 2400, 'box face signature resolves');
    assert.deepEqual(faceResolved.signature, topFace.signature);

    await expectFailure(
      measure(adapter, doc, { kind: 'solid-edge', point: [0, 0, 500] }),
      'MEASURE_INVALID_PICK',
      /not on an edge/,
    );
    await expectFailure(
      measure(adapter, doc, { kind: 'solid-face', point: [0, 0, 500] }),
      'MEASURE_INVALID_PICK',
      /not on a face/,
    );
    await expectFailure(
      measure(adapter, doc, {
        kind: 'solid-edge',
        signature: { kind: 'edge', curve: 'line', mid: [0, 0, 0], length: 0 },
      }),
      'MEASURE_INVALID_SIGNATURE',
      /Invalid edge measurement signature/,
    );
    await expectFailure(
      measure(adapter, doc, {
        kind: 'solid-face',
        signature: { kind: 'face', surf: 'plane', centroid: [0, 0, 0], area: -1 },
      }),
      'MEASURE_INVALID_SIGNATURE',
      /Invalid face measurement signature/,
    );
    await expectFailure(
      measure(adapter, doc, {
        kind: 'solid-edge',
        signature: { ...longEdge.signature, mid: [0, -200, 0] },
      }),
      'MEASURE_EDGE_CHANGED',
      /beyond stable-reference tolerance/,
    );
    await expectFailure(
      measure(adapter, doc, {
        kind: 'solid-face',
        signature: { ...topFace.signature, centroid: [0, 0, 200] },
      }),
      'MEASURE_FACE_CHANGED',
      /beyond stable-reference tolerance/,
    );
    await expectFailure(
      measure(adapter, doc, {
        kind: 'solid-edge',
        signature: { kind: 'edge', curve: 'line', mid: [0, -20, 5], length: 60, axis: [1, 0, 0] },
      }),
      'MEASURE_EDGE_AMBIGUOUS',
      /ambiguous/,
    );
    await expectFailure(
      measure(adapter, doc, {
        kind: 'solid-face',
        signature: { kind: 'face', surf: 'plane', centroid: [0, 0, 5], area: 2400, axis: [0, 0, 1] },
      }),
      'MEASURE_FACE_AMBIGUOUS',
      /ambiguous/,
    );

    // Read-only: measurements must not change document, history or B-Rep analysis.
    assert.equal(serializeCadDocument(doc), before, 'measurement must not mutate the document');
    assert.equal(serializeCadDocument(app.getDocument()), before);
    const analysis = core.getLastAnalysis();
    assert.ok(analysis);
    near(analysis.volume, 24000, 'box volume remains untouched');
  } finally {
    app.dispose();
  }
}

async function cylinderAndFillet() {
  {
    const { app, adapter } = createApp();
    try {
      const [sketchId] = await run(app, 'sketch.create', { support: 'XY' }) as CadSketchId[];
      await run(app, 'sketch.circle', { sketchId, center: [0, 0], diameter: 20 });
      await run(app, 'feature.extrude', { sketchId, distance: 8 });
      await rebuild(app);
      const doc = app.getDocument();

      const rim = await measure(adapter, doc, { kind: 'solid-edge', point: [0, 10, 8] });
      assert.equal(rim.kind, 'solid-edge');
      if (rim.kind !== 'solid-edge') throw new Error('unreachable');
      near(rim.length, 2 * Math.PI * 10, 'cylinder rim length', 1e-3);
      assert.equal(rim.curve, 'circle');
      near(rim.signature.radius ?? 0, 10, 'cylinder rim radius');

      const top = await measure(adapter, doc, { kind: 'solid-face', point: [0, 0, 8] });
      assert.equal(top.kind, 'solid-face');
      if (top.kind !== 'solid-face') throw new Error('unreachable');
      near(top.area, Math.PI * 100, 'cylinder top area', 1e-3);
      assert.equal(top.surf, 'plane');

      const lateral = await measure(adapter, doc, { kind: 'solid-face', point: [10, 0, 4] });
      assert.equal(lateral.kind, 'solid-face');
      if (lateral.kind !== 'solid-face') throw new Error('unreachable');
      near(lateral.area, 2 * Math.PI * 10 * 8, 'cylinder lateral area', 1e-3);
      assert.equal(lateral.surf, 'cylinder');
      near(lateral.signature.radius ?? 0, 10, 'cylinder face radius');

      const rimAgain = await measure(adapter, doc, { kind: 'solid-edge', signature: rim.signature });
      assert.equal(rimAgain.kind, 'solid-edge');
      if (rimAgain.kind !== 'solid-edge') throw new Error('unreachable');
      near(rimAgain.length, 2 * Math.PI * 10, 'cylinder rim signature', 1e-3);
    } finally {
      app.dispose();
    }
  }
  {
    const { app, adapter } = createApp();
    try {
      const { extrudeId } = await plate(app);
      await rebuild(app);
      const edgeRef = await app.captureReference({
        kind: 'edge', sourceFeatureId: extrudeId, point: [0, -20, 0], semanticRole: 'fillet-edge',
      });
      await run(app, 'feature.fillet', { references: [edgeRef], radius: 1 });
      await rebuild(app);
      const doc = app.getDocument();
      const beforeMeasure = serializeCadDocument(doc);

      const filletFace = await measure(adapter, doc, {
        kind: 'solid-face', point: [0, -19.707106781, 0.292893219],
      });
      assert.equal(filletFace.kind, 'solid-face');
      if (filletFace.kind !== 'solid-face') throw new Error('unreachable');
      near(filletFace.area, 30 * Math.PI, 'fillet face area', 1e-3);
      assert.equal(filletFace.surf, 'cylinder');
      near(filletFace.signature.radius ?? 0, 1, 'fillet radius');

      const tangentEdge = await measure(adapter, doc, { kind: 'solid-edge', point: [0, -20, 1] });
      assert.equal(tangentEdge.kind, 'solid-edge');
      if (tangentEdge.kind !== 'solid-edge') throw new Error('unreachable');
      near(tangentEdge.length, 60, 'fillet tangent edge length', 1e-3);

      const topFace = await measure(adapter, doc, { kind: 'solid-face', point: [0, 0, 10] });
      assert.equal(topFace.kind, 'solid-face');
      if (topFace.kind !== 'solid-face') throw new Error('unreachable');
      near(topFace.area, 2400, 'fillet top face area');
      assert.equal(serializeCadDocument(app.getDocument()), beforeMeasure);

      await rewriteHistory(app, adapter, doc, filletFace.signature, topFace.signature);
    } finally {
      app.dispose();
    }
  }
}

async function rewriteHistory(
  app: CadApplicationImpl,
  adapter: OpenCascadeMeasurementAdapter,
  doc: Readonly<CadDocument>,
  filletSignature: Extract<CadMeasurementResult, { kind: 'solid-face' }>['signature'],
  topSignature: Extract<CadMeasurementResult, { kind: 'solid-face' }>['signature'],
) {
  const undo = await app.undo();
  assert.equal(undo.ok, true);
  assert.equal(undo.changed, true);
  const afterUndo = app.getDocument();
  assert.equal(afterUndo.kind === 'part' && afterUndo.features.some(feat => feat.type === 'fillet'), false);
  const topUndo = await measure(adapter, afterUndo, { kind: 'solid-face', signature: topSignature });
  assert.equal(topUndo.kind, 'solid-face');
  if (topUndo.kind !== 'solid-face') throw new Error('unreachable');
  near(topUndo.area, 2400, 'top face survives undo');
  await expectFailure(
    measure(adapter, afterUndo, { kind: 'solid-face', signature: filletSignature }),
    'MEASURE_FACE_CHANGED',
    /beyond stable-reference tolerance/,
  );

  const redo = await app.redo();
  assert.equal(redo.ok, true);
  assert.equal(redo.changed, true);
  const afterRedo = app.getDocument();
  assert.ok(afterRedo.kind === 'part' && afterRedo.features.some(feat => feat.type === 'fillet'));
  const filletRedo = await measure(adapter, afterRedo, { kind: 'solid-face', signature: filletSignature });
  assert.equal(filletRedo.kind, 'solid-face');
  if (filletRedo.kind !== 'solid-face') throw new Error('unreachable');
  near(filletRedo.area, 30 * Math.PI, 'fillet face resolved after redo', 1e-3);

  await rebuild(app);
  const rebuilt = app.getDocument();
  const filletRebuilt = await measure(adapter, rebuilt, { kind: 'solid-face', signature: filletSignature });
  assert.equal(filletRebuilt.kind, 'solid-face');
  if (filletRebuilt.kind !== 'solid-face') throw new Error('unreachable');
  near(filletRebuilt.area, 30 * Math.PI, 'fillet face resolved after rebuild', 1e-3);
  assert.equal(serializeCadDocument(doc), serializeCadDocument(rebuilt));
  assert.equal(serializeCadDocument(rebuilt).includes('TopoDS'), false);
  assert.equal(serializeCadDocument(rebuilt).includes('signature'), false);
}

async function failureModes() {
  {
    const { app, adapter } = createApp();
    try {
      const doc = app.getDocument();
      await expectFailure(
        measure(adapter, doc, { kind: 'solid-edge', point: [0, 0, 0] }),
        'MEASURE_NO_MODEL',
        /no measurable B-Rep/,
      );
      await expectFailure(
        measure(adapter, doc, { kind: 'solid-face', point: [0, 0, 0] }),
        'MEASURE_NO_MODEL',
        /no measurable B-Rep/,
      );
    } finally {
      app.dispose();
    }
  }
  {
    const { app, adapter } = createApp();
    try {
      const { extrudeId } = await plate(app);
      const edgeRef = await app.captureReference({
        kind: 'edge', sourceFeatureId: extrudeId, point: [0, -20, 0], semanticRole: 'oversized-chamfer',
      });
      await run(app, 'feature.chamfer', { references: [edgeRef], distance: 50 });
      const failed = await app.execute({ id: 'document.rebuild', payload: {} });
      assert.equal(failed.ok, false, 'oversized chamfer must fail rebuild');
      await expectFailure(
        measure(adapter, app.getDocument(), { kind: 'solid-face', point: [0, 0, 10] }),
        'MEASURE_RECOMPUTE_FAILED',
        /chamfer|rebuild|B-Rep/i,
      );
    } finally {
      app.dispose();
    }
  }
}

await boxMeasurements();
await cylinderAndFillet();
await failureModes();
console.log('Fusion Measure edge length / face area runtime validation PASS');
