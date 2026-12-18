import assert from 'node:assert/strict';
import initOpenCascade from '../../vendor/toubkal/node_modules/opencascade.js/dist/node.js';
import { captureFace } from '../../vendor/toubkal/src/services/StableRef';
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
  type CadStableReferenceId,
} from '../../src';
import {
  addFusionShellPick,
  commitFusionShell,
  getFusionShellStateFor,
  openFusionShell,
  registerFusionShellApplication,
  setFusionShellThickness,
} from '../../src/web/fusion/FusionShell';

const oc = await initOpenCascade();
const B = { minX: -30, minY: -20, minZ: 0, maxX: 30, maxY: 20, maxZ: 10 };
const near = (a: number, b: number, label: string, tolerance = 1e-4) =>
  assert.ok(Math.abs(a - b) <= tolerance, `${label}: ${a} != ${b}`);

function createApp(document = createEmptyCadDocument('part', { title: 'shell-oracle' })) {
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
  assert.ok(analysis, 'missing OpenCascade analysis');
  return analysis;
}

function shapeFaces(core: OpenCascadePartRuntime) {
  const { oc: kernel, finalShape } = core as unknown as { oc: any; finalShape: any };
  const faces: Array<{ surf: string; centroid: number[]; area: number }> = [];
  for (let index = 0; finalShape; index += 1) {
    const face = captureFace(kernel, finalShape, index);
    if (!face) break;
    faces.push({ surf: face.surf, centroid: face.centroid, area: face.area });
  }
  return faces;
}

function assertBounds(bounds: typeof B, label: string) {
  for (const key of ['minX', 'minY', 'minZ', 'maxX', 'maxY', 'maxZ'] as const) {
    near(bounds[key], B[key], `${label}.${key}`);
  }
}

function hasPlanarFace(
  faces: Array<{ surf: string; centroid: number[]; area: number }>,
  centroid: number[],
  area: number,
  label: string,
) {
  const match = faces.find((face) => face.surf === 'plane'
    && face.centroid.every((value, index) => Math.abs(value - centroid[index]) <= 1e-3)
    && Math.abs(face.area - area) <= 1e-2);
  assert.ok(match, `${label}: missing planar face ${JSON.stringify(centroid)} area ${area} in ${JSON.stringify(faces)}`);
}

async function plate(app: CadApplicationImpl) {
  const [sketch] = await run(app, { id: 'sketch.create', payload: { support: 'XY' } }) as CadSketchId[];
  await run(app, { id: 'sketch.rectangle', payload: { sketchId: sketch, origin: [-30, -20], width: 60, height: 40 } });
  const [extrudeId] = await run(app, {
    id: 'feature.extrude', payload: { sketchId: sketch, distance: 10 },
  }) as CadFeatureId[];
  return { sketch, extrudeId };
}

async function validation() {
  const { core, app } = createApp();
  try {
    assert.equal(app.getCommandAvailability('feature.shell').enabled, false, 'shell requires a body');
    const { extrudeId } = await plate(app);
    await rebuild(core, app);
    assert.equal(app.getCommandAvailability('feature.shell').enabled, true, 'shell enabled after extrude');
    const before = serializeCadDocument(app.getDocument());
    for (const thickness of [0, -2, Number.NaN, Number.POSITIVE_INFINITY]) {
      const result = await app.execute({ id: 'feature.shell', payload: { thickness } });
      assert.equal(result.ok, false, `thickness ${thickness} must fail`);
      assert.match(result.error?.message ?? '', /Shell thickness must be positive/);
      assert.equal(serializeCadDocument(app.getDocument()), before, 'invalid thickness changed document');
    }
    const unknown = await app.execute({
      id: 'feature.shell', payload: { thickness: 2, references: ['ref_missing' as CadStableReferenceId] },
    });
    assert.equal(unknown.ok, false);
    assert.match(unknown.error?.message ?? '', /Unknown stable reference: ref_missing/);
    assert.equal(serializeCadDocument(app.getDocument()), before);

    const edge = await app.captureReference({
      kind: 'edge', sourceFeatureId: extrudeId, point: [0, -20, 0], semanticRole: 'shell-invalid-edge',
    });
    const withEdgeSnapshot = serializeCadDocument(app.getDocument());
    const wrongKind = await app.execute({
      id: 'feature.shell', payload: { thickness: 2, references: [edge] },
    });
    assert.equal(wrongKind.ok, false);
    assert.match(wrongKind.error?.message ?? '', /is not a face/);
    assert.equal(serializeCadDocument(app.getDocument()), withEdgeSnapshot);
  } finally {
    app.dispose();
  }
}

async function openShell() {
  const { core, app } = createApp();
  try {
    const { extrudeId } = await plate(app);
    await rebuild(core, app);
    const ref = await app.captureReference({
      kind: 'face', sourceFeatureId: extrudeId, point: [0, 0, 10], semanticRole: 'shell-remove-face',
    });
    const created = await app.execute({ id: 'feature.shell', payload: { thickness: 2, references: [ref] } });
    assert.equal(created.ok, true, created.error?.message);
    const analysis = await rebuild(core, app);
    near(analysis.volume, 7872, 'open shell volume', 1e-3);
    assert.equal(analysis.featureCount, 2, 'open shell feature count');
    assertBounds(analysis.bounds as typeof B, 'open shell bounds');
    const faces = shapeFaces(core);
    assert.equal(faces.length, 11, 'open shell face count');
    hasPlanarFace(faces, [0, 0, 2], 2016, 'open shell inner bottom');
    hasPlanarFace(faces, [28, 0, 6], 288, 'open shell inner +X wall');
    hasPlanarFace(faces, [-28, 0, 6], 288, 'open shell inner -X wall');
    hasPlanarFace(faces, [0, 18, 6], 448, 'open shell inner +Y wall');
    hasPlanarFace(faces, [0, -18, 6], 448, 'open shell inner -Y wall');
    hasPlanarFace(faces, [0, 0, 10], 384, 'open shell top rim');

    const doc = app.getDocument();
    assert.equal(doc.kind, 'part');
    if (doc.kind !== 'part') throw new Error('expected part');
    const feature = doc.features.at(-1)!;
    assert.equal(feature.type, 'shell');
    assert.equal(feature.name, 'Оболочка 1');
    assert.deepEqual(feature.parameters, { thickness: 2 });
    assert.deepEqual(feature.inputReferences, [ref]);
    assert.equal(doc.stableReferences.at(-1)?.semanticRole, 'shell-remove-face');
    assert.equal(doc.stableReferences.at(-1)?.locator.kind, 'face');

    const parsed = parseCadDocument(serializeCadDocument(doc));
    assert.deepEqual(parseCadDocument(serializeCadDocument(parsed)), parsed, 'shell document roundtrip drifted');
    const reopened = createApp(parsed);
    try {
      const reopenedAnalysis = await rebuild(reopened.core, reopened.app);
      near(reopenedAnalysis.volume, 7872, 'reopened open shell volume', 1e-3);
      assertBounds(reopenedAnalysis.bounds as typeof B, 'reopened open shell bounds');
      assert.equal(shapeFaces(reopened.core).length, 11, 'reopened open shell faces');
    } finally {
      reopened.app.dispose();
    }

    const undo = await app.undo();
    assert.equal(undo.ok, true, undo.error?.message);
    await rebuild(core, app);
    near(core.getLastAnalysis()!.volume, 24000, 'open shell undo volume', 1e-3);
    assert.equal(core.getLastAnalysis()!.featureCount, 1, 'open shell undo feature count');
    const redo = await app.redo();
    assert.equal(redo.ok, true, redo.error?.message);
    await rebuild(core, app);
    near(core.getLastAnalysis()!.volume, 7872, 'open shell redo volume', 1e-3);
    assert.equal(core.getLastAnalysis()!.featureCount, 2, 'open shell redo feature count');
  } finally {
    app.dispose();
  }
}

async function closedShell() {
  const { core, app } = createApp();
  try {
    await plate(app);
    await rebuild(core, app);
    const created = await app.execute({ id: 'feature.shell', payload: { thickness: 2 } });
    assert.equal(created.ok, true, created.error?.message);
    const analysis = await rebuild(core, app);
    near(analysis.volume, 11904, 'closed shell material volume', 1e-3);
    assert.equal(analysis.featureCount, 2, 'closed shell feature count');
    assertBounds(analysis.bounds as typeof B, 'closed shell bounds');
    const faces = shapeFaces(core);
    assert.equal(faces.length, 12, 'closed shell face count');
    hasPlanarFace(faces, [0, 0, 2], 2016, 'closed shell inner bottom');
    hasPlanarFace(faces, [0, 0, 8], 2016, 'closed shell inner top');
    hasPlanarFace(faces, [28, 0, 5], 216, 'closed shell inner +X wall');
    hasPlanarFace(faces, [-28, 0, 5], 216, 'closed shell inner -X wall');
    hasPlanarFace(faces, [0, 18, 5], 336, 'closed shell inner +Y wall');
    hasPlanarFace(faces, [0, -18, 5], 336, 'closed shell inner -Y wall');
    hasPlanarFace(faces, [0, 0, 0], 2400, 'closed shell outer bottom');
    hasPlanarFace(faces, [0, 0, 10], 2400, 'closed shell outer top');

    const parsed = parseCadDocument(serializeCadDocument(app.getDocument()));
    const reopened = createApp(parsed);
    try {
      const reopenedAnalysis = await rebuild(reopened.core, reopened.app);
      near(reopenedAnalysis.volume, 11904, 'reopened closed shell volume', 1e-3);
      assert.equal(shapeFaces(reopened.core).length, 12, 'reopened closed shell faces');
    } finally {
      reopened.app.dispose();
    }

    const undo = await app.undo();
    assert.equal(undo.ok, true, undo.error?.message);
    await rebuild(core, app);
    near(core.getLastAnalysis()!.volume, 24000, 'closed shell undo volume', 1e-3);
    const redo = await app.redo();
    assert.equal(redo.ok, true, redo.error?.message);
    await rebuild(core, app);
    near(core.getLastAnalysis()!.volume, 11904, 'closed shell redo volume', 1e-3);
  } finally {
    app.dispose();
  }
}

async function invalidShellResults() {
  {
    const { core, app } = createApp();
    try {
      const { extrudeId } = await plate(app);
      await rebuild(core, app);
      const top = await app.captureReference({
        kind: 'face', sourceFeatureId: extrudeId, point: [0, 0, 10], semanticRole: 'shell-remove-face',
      });
      const bottom = await app.captureReference({
        kind: 'face', sourceFeatureId: extrudeId, point: [0, 0, 0], semanticRole: 'shell-remove-face',
      });
      const created = await app.execute({
        id: 'feature.shell', payload: { thickness: 20, references: [top, bottom] },
      });
      assert.equal(created.ok, true, created.error?.message);
      const failed = await app.execute({ id: 'document.rebuild', payload: {} });
      assert.equal(failed.ok, false, 'zero-volume open shell must fail');
      assert.match(failed.error?.message ?? '', /Оболочка не построена/, `unexpected zero-volume error: ${failed.error?.message}`);
      assert.match(failed.error?.message ?? '', /нулевой объём/, `unexpected zero-volume detail: ${failed.error?.message}`);
      assert.equal(core.getLastAnalysis(), null, 'failed zero-volume shell must not publish analysis');
    } finally {
      app.dispose();
    }
  }
  {
    const { core, app } = createApp();
    try {
      await plate(app);
      await rebuild(core, app);
      const created = await app.execute({ id: 'feature.shell', payload: { thickness: 5 } });
      assert.equal(created.ok, true, created.error?.message);
      const failed = await app.execute({ id: 'document.rebuild', payload: {} });
      assert.equal(failed.ok, false, 'unchanged closed shell must fail');
      assert.match(failed.error?.message ?? '', /Оболочка не построена/, `unexpected closed-shell error: ${failed.error?.message}`);
      assert.match(failed.error?.message ?? '', /объём тела не уменьшился/, `unexpected closed-shell detail: ${failed.error?.message}`);
      assert.equal(core.getLastAnalysis(), null, 'failed unchanged shell must not publish analysis');
    } finally {
      app.dispose();
    }
  }
}

async function multiPickRollbackPreservesRedo() {
  const { core, app } = createApp();
  const unregister = registerFusionShellApplication(app);
  try {
    const { extrudeId } = await plate(app);
    await rebuild(core, app);
    await run(app, { id: 'sketch.create', payload: { support: 'XY' } });
    const redoSnapshot = serializeCadDocument(app.getDocument());
    const undone = await app.undo();
    assert.equal(undone.ok, true, undone.error?.message);
    const before = serializeCadDocument(app.getDocument());
    assert.equal(app.getState().canRedo, true, 'pre-existing redo must exist');
    const checkpointBefore = app.createCheckpoint();

    openFusionShell(app.getDocument());
    setFusionShellThickness(app.getDocument(), 20);
    const doc = app.getDocument();
    addFusionShellPick(doc, { sourceFeatureId: extrudeId, point: [0, 0, 10], meshId: 'body', faceIndex: 0 });
    addFusionShellPick(doc, { sourceFeatureId: extrudeId, point: [8, 8, 10], meshId: 'body', faceIndex: 0 });
    assert.equal(getFusionShellStateFor(doc).picks.length, 1, 'duplicate face identity must dedupe');
    addFusionShellPick(doc, { sourceFeatureId: extrudeId, point: [0, 0, 0], meshId: 'body', faceIndex: 1 });
    assert.equal(getFusionShellStateFor(doc).picks.length, 2, 'distinct face identity must remain');
    await commitFusionShell(doc);

    const state = getFusionShellStateFor(app.getDocument());
    assert.equal(state.open, true, 'failed multi-pick shell must keep dialog open');
    assert.equal(state.busy, false, 'failed multi-pick shell must clear busy state');
    assert.equal(state.picks.length, 2, 'failed multi-pick shell must keep picks');
    assert.match(state.error ?? '', /Оболочка не построена/, `unexpected multi-pick error: ${state.error}`);
    assert.match(state.error ?? '', /нулевой объём/, `unexpected multi-pick detail: ${state.error}`);
    assert.equal(serializeCadDocument(app.getDocument()), before, 'failed multi-pick commit must restore document');
    assert.deepEqual(app.createCheckpoint(), checkpointBefore, 'failed multi-pick commit must restore history and state');
    assert.equal(app.getState().canRedo, true, 'pre-existing redo must be preserved');
    const redo = await app.redo();
    assert.equal(redo.ok, true, redo.error?.message);
    assert.equal(serializeCadDocument(app.getDocument()), redoSnapshot, 'redo must replay pre-existing frame only');
    const redone = app.getDocument();
    if (redone.kind !== 'part') throw new Error('expected part');
    assert.equal(redone.features.length, 1, 'redo must not resurrect shell feature');
    assert.equal(redone.stableReferences.length, 0, 'redo must not resurrect orphan shell refs');
    const analysis = await rebuild(core, app);
    near(analysis.volume, 24000, 'redone plate volume', 1e-3);
  } finally {
    unregister();
    app.dispose();
  }
}

async function failureRollback() {
  for (const withFace of [false, true]) {
    const { core, app } = createApp();
    const unregister = registerFusionShellApplication(app);
    try {
      const { extrudeId } = await plate(app);
      await rebuild(core, app);
      const before = serializeCadDocument(app.getDocument());
      openFusionShell(app.getDocument());
      setFusionShellThickness(app.getDocument(), 20);
      if (withFace) addFusionShellPick(app.getDocument(), { sourceFeatureId: extrudeId, point: [0, 0, 10] });
      await commitFusionShell(app.getDocument());
      const state = getFusionShellStateFor(app.getDocument());
      assert.equal(state.open, true, 'failed shell must keep dialog open');
      assert.equal(state.busy, false, 'failed shell must clear busy state');
      assert.match(state.error ?? '', /Оболочка не построена/, `unexpected shell error: ${state.error}`);
      assert.equal(serializeCadDocument(app.getDocument()), before, 'failed shell did not restore document');
      const restored = await rebuild(core, app);
      assert.equal(restored.featureCount, 1, 'failed shell left feature behind');
      near(restored.volume, 24000, `failed shell restored volume (face=${withFace})`, 1e-3);
      const doc = app.getDocument();
      if (doc.kind !== 'part') throw new Error('expected part');
      assert.equal(doc.stableReferences.length, 0, 'failed shell left stable references');
      assert.equal(doc.features.length, 1, 'failed shell left features');

      // The same still-open dialog can recover and commit a valid shell.
      setFusionShellThickness(app.getDocument(), 2);
      await commitFusionShell(app.getDocument());
      const closed = getFusionShellStateFor(app.getDocument());
      assert.equal(closed.open, false, 'recovered shell must close dialog');
      const analysis = await rebuild(core, app);
      near(analysis.volume, withFace ? 7872 : 11904,
        `recovered ${withFace ? 'open' : 'closed'} shell volume`, 1e-3);
      assert.equal(analysis.featureCount, 2);
    } finally {
      unregister();
      app.dispose();
    }
  }
}

async function openShellThicknessSix() {
  const { core, app } = createApp();
  try {
    const { extrudeId } = await plate(app);
    await rebuild(core, app);
    const ref = await app.captureReference({
      kind: 'face', sourceFeatureId: extrudeId, point: [0, 0, 10], semanticRole: 'shell-remove-face',
    });
    const result = await app.execute({ id: 'feature.shell', payload: { thickness: 6, references: [ref] } });
    assert.equal(result.ok, true, result.error?.message);
    const analysis = await rebuild(core, app);
    near(analysis.volume, 18624, 'open shell thickness 6 volume', 1e-3);
    assertBounds(analysis.bounds as typeof B, 'open shell thickness 6 bounds');
  } finally {
    app.dispose();
  }
}

await validation();
await openShell();
await closedShell();
await invalidShellResults();
await multiPickRollbackPreservesRedo();
await failureRollback();
await openShellThicknessSix();
console.log('Fusion solid shell oracle PASS');
