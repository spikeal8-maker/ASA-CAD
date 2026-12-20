import assert from 'node:assert/strict';
import initOpenCascade from '../../vendor/toubkal/node_modules/opencascade.js/dist/node.js';
import { OpenCascadePartRenderAdapter } from '../../src/runtime/OpenCascadePartRenderAdapter';
import { boundarySegments } from '../../src/web/viewport/ViewportBoundaries';
import {
  CadApplicationImpl, OpenCascadePartRuntime, PlaneGCSSketchSolverRuntime, SolvedSketchPartRuntimeAdapter,
  createEmptyCadDocument, parseCadDocument, serializeCadDocument,
  type CadPartDocument, type CadPlaneName,
} from '../../src';

type Point = [number, number, number];
type Plane = CadPlaneName | 'face';
const oc = await initOpenCascade();
const shift = Math.tan(Math.PI / 18);
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < .001, a + ' != ' + b);
const top: Point = [0, 0, 10], right: Point = [30, 0, 5], front: Point = [0, -20, 5];
const cases: [Plane, Point, number, 'minX'|'maxX'|'minY'|'maxY', number][] = [
  ['XY', right, 24000 - 2000 * shift, 'minX', -30],
  ['face', front, 24000 - 3000 * shift, 'maxY', 20],
  // The origin planes pass through the middle of the block. Volume alone cannot detect this draft.
  ['XZ', right, 24000, 'maxX', 30 + 20 * shift],
  ['YZ', front, 24000, 'minY', -20 - 30 * shift],
];

for (const kind of ['box', 'objects']) {
  const runtime = new OpenCascadePartRuntime(oc);
  const app = new CadApplicationImpl(createEmptyCadDocument('part', { title: 'Проверка уклона' }),
    new SolvedSketchPartRuntimeAdapter(runtime, new PlaneGCSSketchSolverRuntime()));
  const rebuild = () => app.execute({ id: 'document.rebuild', payload: {} });
  const model = () => serializeCadDocument(app.getDocument());
  try {
    const base = await app.execute(kind === 'box'
      ? { id: 'feature.box', payload: { sizeX: 60, sizeY: 40, sizeZ: 10 } }
      : { id: 'feature.objects', payload: { objects: [{
        id: 'b', name: 'Брусок', color: '#cc2211', z: 0,
        shape: { kind: 'box', x: 0, y: 0, width: 60, length: 40, height: 10, wall: 2, angle: 0, cut: false },
      }] } });
    assert.ok(base.ok && (await rebuild()).ok);
    const sourceFeatureId = (app.getDocument() as CadPartDocument).features[0].id;
    const before = model();
    const draft = (angle: number, plane: Plane, point: Point) =>
      app.executeReferenced((plane === 'face' ? [point, top] : [point]).map((p, i) => ({
        kind: 'face', sourceFeatureId, point: p, semanticRole: i ? 'draft-fixed' : 'draft-side',
      })), references => ({ id: 'feature.draft', payload: { angle, plane, references } }));
    for (const [plane, point, expected, bound, length] of cases) {
      const applied = await draft(10, plane, point);
      assert.ok(applied.ok, applied.error?.message);
      const built = await rebuild();
      assert.ok(built.ok, built.error?.message);
      const analysis = runtime.getLastAnalysis();
      assert.ok(analysis);
      near(analysis.volume, expected);
      near(analysis.bounds[bound], length);
      const invalid = parseCadDocument(model()) as CadPartDocument;
      invalid.features.at(-1)!.parameters.angle = 0;
      assert.throws(() => parseCadDocument(JSON.stringify(invalid)));
      assert.ok((await app.undo()).ok);
      assert.equal(model(), before);
      for (const [angle, support] of [[0, 'XY'], [90, 'XY'], [NaN, 'XY'], [10, 'YZ']] as const) {
        assert.equal((await draft(angle, support, right)).ok, false);
        assert.equal(model(), before);
        assert.ok(app.getState().canRedo);
      }
    }
    // The 20° ridge between the drafted +X face and the top must survive tessellation.
    assert.ok((await draft(70, 'XY', right)).ok && (await rebuild()).ok);
    const mesh = new OpenCascadePartRenderAdapter(runtime).getRenderModel(app.getDocument())?.meshes[0];
    assert.ok(mesh);
    const { positions, chain } = boundarySegments(mesh);
    assert.equal(positions.length / 6, 12, 'drafted block must retain all twelve edges');
    const x = 30 - 10 * Math.tan(70 * Math.PI / 180);
    const ridge = positions.findIndex((v, i) => i % 6 === 0 && Math.abs(v - x) < 1e-4
      && Math.abs(positions[i + 3] - x) < 1e-4 && positions[i + 2] === 10 && positions[i + 5] === 10
      && Math.min(positions[i + 1], positions[i + 4]) === -20 && Math.max(positions[i + 1], positions[i + 4]) === 20);
    assert.ok(ridge >= 0, 'missing upper edge of +X draft at x=' + x);
    assert.deepEqual(chain(ridge / 3), [ridge / 3]);
    assert.ok((await app.undo()).ok);
    assert.equal(model(), before);
    // The requested angle crosses the opposite side. Discard the failed operation and its references.
    assert.ok((await draft(89.5, 'XY', right)).ok);
    assert.equal((await rebuild()).ok, false);
    assert.ok((await app.discardLastChange()).ok);
    assert.equal(model(), before);
    assert.ok(app.getState().canRedo);
    console.log('Draft XY, XZ, YZ, face, 70° ridge, rollback and history PASS', kind);
  } finally {
    app.dispose();
  }
}
