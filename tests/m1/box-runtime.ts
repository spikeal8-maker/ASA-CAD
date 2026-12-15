import { boxControls } from '../../src/web/vassalite/boxControls';
import assert from 'node:assert/strict';
import {
  CadApplicationImpl, createEmptyCadDocument, OpenCascadePartRuntime, parseCadDocument,
  PlaneGCSSketchSolverRuntime, resolveCadBackendCommandId, serializeCadDocument,
  SolvedSketchPartRuntimeAdapter, type CadPartDocument,
} from '../../src';

export async function verifyBox(oc: ConstructorParameters<typeof OpenCascadePartRuntime>[0]) {
  const kernel = new OpenCascadePartRuntime(oc);
  const runtime = new SolvedSketchPartRuntimeAdapter(kernel, new PlaneGCSSketchSolverRuntime());
  const app = new CadApplicationImpl(createEmptyCadDocument('part'), runtime);
  const make = (sizeX: number, sizeY: number, sizeZ: number) =>
    app.execute({ id: 'feature.box', payload: { sizeX, sizeY, sizeZ } });
  const part = () => app.getDocument() as CadPartDocument;
  const snapshot = () => serializeCadDocument(part());
  async function checkSolid(x: number) {
    const rebuilt = await app.execute({ id: 'document.rebuild', payload: {} });
    assert.ok(rebuilt.ok, rebuilt.error?.message);
    const analysis = kernel.getLastAnalysis();
    assert.ok(analysis);
    const { minX, maxX, minY, maxY, minZ, maxZ } = analysis.bounds;
    const numbers = [minX, maxX, minY, maxY, minZ, maxZ, analysis.volume];
    [-x / 2, x / 2, -20, 20, 0, 10, x * 400].forEach((expected, i) =>
      assert.ok(Math.abs(numbers[i] - expected) < 1e-4, numbers[i] + ' != ' + expected));
  }
  try {
    assert.equal(resolveCadBackendCommandId('feature.box'), 'feature.box');
    const empty = snapshot();
    for (const units of ['cm', 'm', 'inch'] as const) {
      await app.replaceDocument(createEmptyCadDocument('part', { units }));
      const before = snapshot();
      assert.equal(app.getCommandAvailability('feature.box').enabled, false);
      assert.equal((await make(60, 40, 10)).ok, false);
      assert.equal(snapshot(), before);
      assert.equal(app.getState().canUndo, false);
    }
    await app.replaceDocument(parseCadDocument(empty));
    for (const bad of [0, -1, NaN, Infinity, 1e-8, Number.MAX_VALUE]) {
      for (const result of [await make(bad, 40, 10), await make(60, bad, 10), await make(60, 40, bad)]) {
        assert.equal(result.ok, false);
        assert.equal(result.changed, false);
      }
      assert.equal(snapshot(), empty);
      assert.equal(app.getState().canUndo, false);
      assert.equal(app.getState().dirty, false);
    }
    const created = await make(60, 40, 10);
    assert.ok(created.ok, created.error?.message);
    assert.equal(part().schemaVersion, 4);
    assert.equal(part().sketches.length, 1);
    assert.equal(part().sketches[0].support, 'XY');
    assert.equal(part().sketches[0].entities.length, 4);
    assert.equal(part().constraints.length, 8);
    assert.deepEqual(part().dimensions.map(d => [d.name, d.value, d.driving]), [['width', 60, true], ['height', 40, true]]);
    assert.equal(part().features.length, 1);
    assert.equal(part().features[0].type, 'extrude');
    assert.equal(part().bodies.length, 1);
    const first = snapshot();
    const fields = boxControls(part());
    assert.ok(fields);
    assert.equal(fields.x.id, part().dimensions[0].id);
    assert.equal(fields.y.id, part().dimensions[1].id);
    const mutations: Array<(p: CadPartDocument) => void> = [
      p => { p.units = 'inch'; },
      p => { p.features[0].suppressed = true; },
      p => { p.features[0].parameters.reverse = true; },
      p => { p.features[0].parameters.sketchId = 'dangling'; },
      p => { p.features.push(p.features[0]); },
      p => { p.sketches[0].support = 'XZ'; },
      p => { p.dimensions[1].entityIds[0] = p.dimensions[0].entityIds[0]; },
      p => { p.dimensions[0].driving = false; },
      p => { p.sketches[0].dimensionIds.pop(); },
      p => { p.constraints[0] = p.constraints[2]; },
      p => {
        const c = p.constraints.find(c => c.type === 'coincident')!;
        if (c.type === 'coincident') c.data.refs[0].point = 'a';
      },
      p => {
        const edge = p.sketches[0].entities[0];
        if (edge.type === 'line') edge.data.construction = true;
      },
    ];
    for (const change of mutations) {
      const copy = structuredClone(part());
      change(copy);
      assert.equal(boxControls(copy), null, 'must not guess dimensions for an unsupported profile');
    }
    assert.equal(snapshot(), first);
    assert.equal((await make(10, 10, 10)).ok, false);
    assert.equal(snapshot(), first);
    await checkSolid(60);
    assert.equal((await app.undo()).changed, true);
    assert.equal(snapshot(), empty);
    assert.equal(app.getState().canUndo, false);
    assert.equal((await app.redo()).changed, true);
    assert.equal(snapshot(), first);
    const width = part().dimensions[0].id;
    const sketch = part().sketches[0].id;
    await app.replaceDocument(parseCadDocument(first));
    const edit = await app.execute({ id: 'part.dimension.setValue', payload: { dimensionId: width, value: 80 } });
    assert.ok(edit.ok, edit.error?.message);
    await checkSolid(80);
    await app.replaceDocument(parseCadDocument(snapshot()));
    assert.equal(part().dimensions[0].id, width);
    assert.equal(part().sketches[0].id, sketch);
    await checkSolid(80);
    console.log('Box v4 • 24000 → 32000 mm³, one Undo, Redo and reopen PASS');
  } finally { app.dispose(); }
}
