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
} from '../../src';

// Legacy saved documents have no anchor/entrySide on blind cuts. They must
// rebuild with the exact pre-PR prism behavior, not the new bounded rejection.
const oc = await initOpenCascade();
const near = (a: number, b: number, label: string) =>
  assert.ok(Math.abs(a - b) < 1e-4, `${label}: ${a} != ${b}`);

function createApp(document = createEmptyCadDocument('part', { title: 'legacy-cut' })) {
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
  assert.equal(result.ok, true, `legacy rebuild must not fail: ${result.error?.message}`);
  const analysis = core.getLastAnalysis();
  assert.ok(analysis, 'expected a B-Rep result');
  return analysis;
}

function cylinders(core: OpenCascadePartRuntime) {
  const { oc: kernel, finalShape } = core as unknown as { oc: any; finalShape: any };
  const found = [];
  for (let index = 0; finalShape; index += 1) {
    const face = captureFace(kernel, finalShape, index);
    if (!face) break;
    if (face.surf === 'cylinder') found.push({ centroid: face.centroid, radius: face.radius });
  }
  return found;
}

async function legacyCut(reverse: boolean) {
  const { core, app } = createApp();
  try {
    const [plateSketch] = await run(app, { id: 'sketch.create', payload: { support: 'XY' } }) as CadSketchId[];
    await run(app, { id: 'sketch.rectangle', payload: { sketchId: plateSketch, origin: [-30, -20], width: 60, height: 40 } });
    const [extrudeId] = await run(app, { id: 'feature.extrude', payload: { sketchId: plateSketch, distance: 10, reverse } });
    assert.ok(extrudeId);
    const [holeSketch] = await run(app, { id: 'sketch.create', payload: { support: 'XY' } }) as CadSketchId[];
    await run(app, { id: 'sketch.circle', payload: { sketchId: holeSketch, center: [0, 0], diameter: 12 } });
    await run(app, { id: 'feature.cutExtrude', payload: { sketchId: holeSketch, end: 'blind', distance: 4 } });
    const feature = app.getDocument().kind === 'part' ? app.getDocument().features.at(-1) : null;
    assert.ok(feature && feature.type === 'cut-extrude');
    assert.equal('anchor' in feature.parameters, false, 'legacy feature must not invent an anchor');
    assert.equal('entrySide' in feature.parameters, false, 'legacy feature must not invent entrySide');
    const analysis = await rebuild(core, app);
    near(analysis.volume, reverse ? 24000 - Math.PI * 36 * 4 : 24000, 'legacy volume');
    near(analysis.bounds.minZ, reverse ? -10 : 0, 'legacy minZ');
    near(analysis.bounds.maxZ, reverse ? 0 : 10, 'legacy maxZ');
    const walls = cylinders(core);
    if (reverse) {
      assert.equal(walls.length, 1, 'legacy reverse cut still removes material');
      near(walls[0].centroid[2], -2, 'legacy reverse cut centroid z');
      near(walls[0].radius!, 6, 'legacy reverse cylinder radius');
    } else {
      assert.equal(walls.length, 0, 'legacy forward no-op must not create a cylindrical wall');
    }
    return { core, app, serialized: serializeCadDocument(app.getDocument()), featureId: feature.id as CadFeatureId };
  } catch (error) {
    app.dispose();
    throw error;
  }
}

const forward = await legacyCut(false);
try {
  const reopened = createApp(parseCadDocument(forward.serialized));
  try {
    const analysis = await rebuild(reopened.core, reopened.app);
    near(analysis.volume, 24000, 'reopened legacy forward volume');
    assert.equal(cylinders(reopened.core).length, 0, 'reopened legacy forward cut remains a no-op');
  } finally {
    reopened.app.dispose();
  }
} finally {
  forward.app.dispose();
}

const reverse = await legacyCut(true);
try {
  const first = await reverse.app.discardLastChange?.();
  assert.equal(first?.ok, true, 'rollback of a real feature succeeds');
  assert.equal(first?.changed, true);
  const second = await reverse.app.discardLastChange?.();
  assert.equal(second?.ok, false, 'missing rollback frame is reported, not ignored');
  assert.equal(second?.error?.code, 'CAD_NO_LAST_CHANGE');
} finally {
  reverse.app.dispose();
}
console.log('Fusion legacy blind-cut compatibility PASS');
