import assert from 'node:assert/strict';
import initOpenCascade from '../../vendor/toubkal/node_modules/opencascade.js/dist/node.js';
import {
  CadApplicationImpl, OpenCascadePartRuntime, PlaneGCSSketchSolverRuntime, SolvedSketchPartRuntimeAdapter,
  createEmptyCadDocument, parseCadDocument, serializeCadDocument, type CadSketchId,
} from '../../src';
import { fuseExtrusion } from '../../src/runtime/OpenCascadeExtrude';

const oc = await initOpenCascade();
function fixture(doc = createEmptyCadDocument('part', { title: 'Материал выдавливания' })) {
  return new CadApplicationImpl(doc, new SolvedSketchPartRuntimeAdapter(
    new OpenCascadePartRuntime(oc), new PlaneGCSSketchSolverRuntime(),
  ));
}
type App = CadApplicationImpl;
async function run(app: App, command: Parameters<App['execute']>[0]) {
  const result = await app.execute(command);
  assert.ok(result.ok, result.error?.message);
  return result.createdIds?.[0];
}
const rebuild = (app: App) => run(app, { id: 'document.rebuild', payload: {} });
const saved = (app: App) => serializeCadDocument(app.getDocument());
function volume(app: App, expected: number) {
  const actual = app.getModelVolume()!;
  assert.ok(Math.abs(actual - expected) < 1e-4, actual + ' != ' + expected);
}
async function circle(app: App, x = 0) {
  const sketchId = await run(app, { id: 'sketch.create', payload: { support: 'XY' } }) as CadSketchId;
  await run(app, { id: 'sketch.circle', payload: { sketchId, center: [x,0], diameter: 10 } });
  await run(app, { id: 'sketch.finish', payload: { sketchId } });
  await rebuild(app);
  return sketchId;
}
async function reopen(app: App, expected: number, flag: boolean | undefined) {
  const state = saved(app);
  const loaded = parseCadDocument(state);
  assert.equal(loaded.kind, 'part');
  assert.equal(loaded.features.at(-1)!.parameters.requireGrowth, flag);
  const copy = fixture(loaded);
  try {
    await rebuild(copy);
    volume(copy, expected);
    assert.equal(saved(copy), state);
  } finally { copy.dispose(); }
}

const app = fixture();
try {
  const base = 60 * 40 * 10;
  await run(app, { id: 'feature.box', payload: { sizeX: 60, sizeY: 40, sizeZ: 10 } });
  const sketchId = await circle(app);
  volume(app, base);
  const before = saved(app);
  for (const distance of [4,10]) {
    await run(app, { id: 'feature.extrude', payload: { sketchId, distance, requireGrowth: true } });
    const rejected = await app.execute({ id: 'document.rebuild', payload: {} });
    assert.equal(rejected.ok, false);
    assert.match(rejected.error?.message ?? '', /не добавляет материал/);
    assert.ok((await app.discardLastChange()).ok);
    assert.equal(saved(app), before);
    assert.equal(app.getState().canRedo, false);
    volume(app, base);
  }
  // Documents written before the material check must still reproduce their history.
  await run(app, { id: 'feature.extrude', payload: { sketchId, distance: 4 } });
  await rebuild(app);
  await reopen(app, base, undefined);
  assert.ok((await app.undo()).ok);
  assert.equal(saved(app), before);
  for (const options of [{ distance: 13 }, { distance: 3, reverse: true }, { distance: 6, symmetric: true }]) {
    await run(app, { id: 'feature.extrude', payload: { sketchId, ...options, requireGrowth: true } });
    await rebuild(app);
    volume(app, base + Math.PI * 75);
    assert.ok((await app.undo()).ok);
    assert.equal(saved(app), before);
    assert.ok((await app.redo()).ok);
    await reopen(app, base + Math.PI * 75, true);
    assert.ok((await app.undo()).ok);
  }
  const separate = await circle(app, 80);
  await run(app, { id: 'feature.extrude', payload: { sketchId: separate, distance: 5, requireGrowth: true } });
  await rebuild(app);
  await reopen(app, base + Math.PI * 125, true);
  console.log('PASS extrusion growth, rollback, legacy replay, partial/reverse/symmetric, detached, undo/redo and reopen');
} finally { app.dispose(); }

// Inject failures at the wrapper boundary to count releases independently of geometry.
for (const failure of ['constructor','build','null','invalid']) {
  const freed: string[] = [];
  const target = { delete: () => freed.push('target') };
  const prism = { delete: () => freed.push('prism') };
  const fake = {
    Message_ProgressRange_1: class { delete() { freed.push('progress'); } },
    BRepAlgoAPI_Fuse_3: class {
      constructor() { if (failure === 'constructor') throw 1; }
      IsDone() { return failure !== 'build'; }
      Shape() { return { IsNull: () => failure === 'null', delete: () => freed.push('result') }; }
      delete() { freed.push('operation'); }
    },
    BRepCheck_Analyzer: class {
      IsValid_2() { return false; }
      delete() { freed.push('analyzer'); }
    },
  };
  assert.throws(() => fuseExtrusion(fake, target, prism, true, false), /Не удалось объединить/);
  const expected = ['progress','prism'];
  if (failure !== 'constructor') expected.push('operation');
  if (failure === 'null' || failure === 'invalid') expected.push('result');
  if (failure === 'invalid') expected.push('analyzer');
  assert.deepEqual(freed.sort(), expected.sort());
}
console.log('PASS extrusion resource cleanup on failed constructor, failed operation, null and invalid shapes');
