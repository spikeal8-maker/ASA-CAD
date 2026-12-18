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
  type CadFeatureId,
  type CadSketchId,
} from '../../src';

const oc = await initOpenCascade();
const B = { minX: -30, minY: -20, minZ: 0, maxX: 30, maxY: 20, maxZ: 10 };
const near = (a: number, b: number, label: string, tolerance = 1e-4) =>
  assert.ok(Math.abs(a - b) <= tolerance, `${label}: ${a} != ${b}`);

function createApp(document = createEmptyCadDocument('part', { title: 'chamfer' })) {
  const core = new OpenCascadePartRuntime(oc);
  const app = new CadApplicationImpl(
    document,
    new SolvedSketchPartRuntimeAdapter(core, new PlaneGCSSketchSolverRuntime()),
  );
  return { core, app };
}

async function run(app: CadApplicationImpl, command: Parameters<CadApplicationImpl['execute']>[0]) {
  const result = await app.execute(command);
  assert.equal(result.ok, true, `${command.id}: ${result.error?.message}`);
  return result.createdIds ?? [];
}

async function rebuild(core: OpenCascadePartRuntime, app: CadApplicationImpl) {
  const result = await app.execute({ id: 'document.rebuild', payload: {} });
  assert.equal(result.ok, true, `rebuild failed: ${result.error?.message}`);
  const analysis = core.getLastAnalysis();
  assert.ok(analysis);
  return analysis;
}

async function plate(app: CadApplicationImpl) {
  const [sketch] = await run(app, { id: 'sketch.create', payload: { support: 'XY' } }) as CadSketchId[];
  await run(app, { id: 'sketch.rectangle', payload: { sketchId: sketch, origin: [-30, -20], width: 60, height: 40 } });
  const [extrudeId] = await run(app, {
    id: 'feature.extrude', payload: { sketchId: sketch, distance: 10 },
  }) as CadFeatureId[];
  return extrudeId;
}

function assertBounds(bounds: typeof B, label: string) {
  for (const key of ['minX', 'minY', 'minZ', 'maxX', 'maxY', 'maxZ'] as const) {
    near(bounds[key], B[key], `${label}.${key}`);
  }
}

function planarFaceAreas(core: OpenCascadePartRuntime): number[] {
  const { oc: kernel, finalShape } = core as unknown as { oc: any; finalShape: any };
  const areas: number[] = [];
  if (!finalShape) return areas;
  const explorer = new kernel.TopExp_Explorer_2(
    finalShape, kernel.TopAbs_ShapeEnum.TopAbs_FACE, kernel.TopAbs_ShapeEnum.TopAbs_SHAPE,
  );
  try {
    while (explorer.More()) {
      const face = kernel.TopoDS.Face_1(explorer.Current());
      const props = new kernel.GProp_GProps_1();
      kernel.BRepGProp.SurfaceProperties_1(face, props, true, true);
      areas.push(Math.abs(props.Mass()));
      props.delete();
      face.delete();
      explorer.Next();
    }
  } finally {
    explorer.delete();
  }
  return areas.sort((a, b) => a - b);
}

async function successUndoReopen() {
  const { core, app } = createApp();
  try {
    const extrudeId = await plate(app);
    const base = await rebuild(core, app);
    near(base.volume, 24000, 'plate volume');
    assert.equal(app.getCommandAvailability('feature.chamfer').enabled, false,
      'chamfer requires a stable edge/face reference');
    const faceRef = await app.captureReference({
      kind: 'face', sourceFeatureId: extrudeId, point: [0, 0, 10], semanticRole: 'sketch-support-face',
    });
    assert.equal(app.getCommandAvailability('feature.chamfer').enabled, true);
    const edgeRef = await app.captureReference({
      kind: 'edge', sourceFeatureId: extrudeId, point: [0, -20, 0], semanticRole: 'chamfer-edge',
    });

    const untouched = serializeCadDocument(app.getDocument());
    const part = () => app.getDocument().kind === 'part' ? app.getDocument() : null;
    const reject = async (payload: Record<string, unknown>, pattern: RegExp) => {
      const result = await app.execute({
        id: 'feature.chamfer', payload,
      } as Parameters<CadApplicationImpl['execute']>[0]);
      assert.equal(result.ok, false, `expected rejection ${String(pattern)}`);
      assert.match(result.error?.message ?? '', pattern);
    };
    await reject({ references: [edgeRef], distance: 0 }, /Chamfer distance must be positive/);
    await reject({ references: [edgeRef], distance: -2 }, /Chamfer distance must be positive/);
    await reject({ references: [edgeRef], distance: Number.NaN }, /Chamfer distance must be positive/);
    await reject({ references: [], distance: 2 }, /requires at least one stable edge reference/);
    await reject({ references: ['ref_missing'], distance: 2 }, /Unknown stable reference: ref_missing/);
    await reject({ references: [faceRef], distance: 2 }, /is not an edge/);
    assert.equal(serializeCadDocument(app.getDocument()), untouched, 'rejected chamfers must not mutate the document');
    assert.equal(part()?.features.length, 1, 'rejected chamfers must not add features');
    assert.equal(part()?.stableReferences.length, 2);

    const [featureId] = await run(app, {
      id: 'feature.chamfer', payload: { references: [edgeRef], distance: 2 },
    }) as CadFeatureId[];
    const feature = part()?.features.at(-1);
    assert.equal(feature?.id, featureId);
    assert.equal(feature?.type, 'chamfer');
    assert.equal(feature?.name, 'Фаска 1');
    assert.deepEqual(feature?.parameters, { distance: 2 });
    assert.deepEqual(feature?.inputReferences, [edgeRef]);
    const chamfered = await rebuild(core, app);
    near(chamfered.volume, 24000 - 0.5 * 2 * 2 * 60, 'chamfer volume');
    assertBounds(chamfered.bounds as typeof B, 'chamfer bounds');

    const areas = planarFaceAreas(core);
    assert.equal(areas.length, 7, 'chamfered box must have seven planar faces');
    assert.ok(areas.some((area) => Math.abs(area - 120 * Math.SQRT2) < 1e-3),
      `OpenCascade chamfer face area missing in ${JSON.stringify(areas)}`);

    const undo = await app.undo();
    assert.equal(undo.ok, true);
    assert.equal(undo.changed, true);
    assert.equal(part()?.features.some((item) => item.type === 'chamfer'), false, 'undo removes chamfer feature');
    assert.equal(part()?.stableReferences.length, 2, 'undo keeps captured edge reference');
    near(core.getLastAnalysis()!.volume, 24000, 'undo volume');
    const redo = await app.redo();
    assert.equal(redo.ok, true);
    assert.equal(redo.changed, true);
    assert.equal(part()?.features.at(-1)?.type, 'chamfer');
    near(core.getLastAnalysis()!.volume, 24000 - 120, 'redo volume');

    const saved = serializeCadDocument(app.getDocument());
    const reopened = createApp(parseCadDocument(saved));
    try {
      const again = await rebuild(reopened.core, reopened.app);
      near(again.volume, 24000 - 120, 'reopened chamfer volume');
      const restored = reopened.app.getDocument().kind === 'part' ? reopened.app.getDocument() : null;
      assert.equal(restored?.features.at(-1)?.type, 'chamfer');
      assert.equal(restored?.features.at(-1)?.name, 'Фаска 1');
      assert.deepEqual(restored?.features.at(-1)?.parameters, { distance: 2 });
      assert.deepEqual(restored?.features.at(-1)?.inputReferences, [edgeRef]);
    } finally {
      reopened.app.dispose();
    }
  } finally {
    app.dispose();
  }
}

async function failedChamferRollsBack() {
  const { core, app } = createApp();
  try {
    const extrudeId = await plate(app);
    await rebuild(core, app);
    const before = serializeCadDocument(app.getDocument());
    const edgeRef = await app.captureReference({
      kind: 'edge', sourceFeatureId: extrudeId, point: [0, -20, 0], semanticRole: 'chamfer-edge',
    });
    const feature = await app.execute({
      id: 'feature.chamfer', payload: { references: [edgeRef], distance: 50 },
    });
    assert.equal(feature.ok, true);
    const failed = await app.execute({ id: 'document.rebuild', payload: {} });
    assert.equal(failed.ok, false, 'oversized chamfer must fail in OpenCascade');
    const message = failed.error?.message ?? '';
    assert.match(message, /chamfer/i, `failed chamfer must report an explicit error, got: ${message}`);
    assert.equal(core.getLastAnalysis(), null, 'failed chamfer clears the last valid analysis');
    const rolled = await app.discardLastChange();
    assert.equal(rolled.ok, true, rolled.error?.message);
    assert.equal(serializeCadDocument(app.getDocument()), before, 'rollback restores byte-identical pre-commit document');
    const part = () => app.getDocument().kind === 'part' ? app.getDocument() : null;
    assert.equal(part()?.features.length, 1, 'failed chamfer must not leave a chamfer feature');
    assert.equal(part()?.stableReferences.length, 0, 'failed chamfer rollback must remove captured edge reference');
    assert.equal(app.getState().canRedo, false, 'failed chamfer rollback must not pollute redo');
    const redo = await app.redo();
    assert.equal(redo.changed, false, 'redo after failed chamfer rollback must be empty');
    const undo = await app.undo();
    assert.equal(undo.ok, true, undo.error?.message);
    assert.equal(undo.changed, true, 'prior undo history must still work after rollback');
    assert.equal(part()?.features.length, 0, 'undo after rollback reverses the previous extrude');
    const restored = createApp(parseCadDocument(before));
    try {
      near((await rebuild(restored.core, restored.app)).volume, 24000, 'rollback volume');
    } finally {
      restored.app.dispose();
    }
  } finally {
    app.dispose();
  }
}

await successUndoReopen();
await failedChamferRollsBack();
console.log('Fusion chamfer runtime/OCC validation PASS');
