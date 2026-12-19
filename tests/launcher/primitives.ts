import assert from 'node:assert/strict';
import initOpenCascade from '../../vendor/toubkal/node_modules/opencascade.js/dist/node.js';
import {
  CadApplicationImpl, OpenCascadePartRuntime, PlaneGCSSketchSolverRuntime, SolvedSketchPartRuntimeAdapter,
  createEmptyCadDocument, parseCadDocument, serializeCadDocument,
} from '../../src';
import { primitiveKinds, type Primitive } from '../../src/contracts/primitive';

const oc = await initOpenCascade();
function create() {
  return new CadApplicationImpl(createEmptyCadDocument('part', { title: 'Фигуры' }),
    new SolvedSketchPartRuntimeAdapter(new OpenCascadePartRuntime(oc), new PlaneGCSSketchSolverRuntime()));
}
const params: Primitive = { kind: 'box', x: 7, y: 0, width: 30, length: 20, height: 15, cut: false, angle: 0, wall: 4 };
async function add(app: CadApplicationImpl, overrides: Partial<Primitive>) {
  const result = await app.execute({ id: 'feature.primitive', payload: { ...params, ...overrides } });
  assert.ok(result.ok, result.error?.message);
  const rebuilt = await app.execute({ id: 'document.rebuild', payload: {} });
  assert.ok(rebuilt.ok, rebuilt.error?.message);
  assert.ok(app.getModelVolume()! > 0);
  return app.getModelVolume()!;
}
for (const kind of primitiveKinds) {
  const app = create();
  const volume = await add(app, { kind });
  const saved = serializeCadDocument(app.getDocument());
  const reopened = create();
  await reopened.replaceDocument(parseCadDocument(saved));
  assert.ok(Math.abs(reopened.getModelVolume()! - volume) < 1e-4);
  assert.ok((await app.undo()).ok);
  assert.ok(!app.getState().canUndo);
  assert.ok((await app.redo()).ok);
  assert.equal(serializeCadDocument(app.getDocument()), saved);
  console.log(kind, volume);
  reopened.dispose();
  app.dispose();
}
const app = create();
const stock = await add(app, {});
assert.ok(Math.abs(stock - 9000) < 1e-4);
const drilled = await add(app, { kind: 'cylinder', width: 8, cut: true, y: -4 });
assert.ok(Math.abs(drilled - (stock - Math.PI * 16 * 15)) < 1e-4);
const raised = await add(app, { kind: 'star', x: 13, y: 5, angle: 30, height: 20 });
assert.ok(raised > drilled);
const before = serializeCadDocument(app.getDocument());
assert.equal((await app.execute({ id: 'feature.primitive', payload: { ...params, kind: 'tube', wall: 15 } })).ok, false);
assert.equal(serializeCadDocument(app.getDocument()), before);
app.dispose();
