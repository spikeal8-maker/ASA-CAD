import assert from 'node:assert/strict';
import initOpenCascade from '../../vendor/toubkal/node_modules/opencascade.js/dist/node.js';
import { captureFace } from '../../vendor/toubkal/src/services/StableRef';
import { OpenCascadePartRenderAdapter } from '../../src/runtime/OpenCascadePartRenderAdapter';
import { previewProfile, previewSpan } from '../../src/web/viewport/ExtrudePreviewGeometry';
import {
  CadApplicationImpl, OpenCascadePartRuntime, PlaneGCSSketchSolverRuntime, SolvedSketchPartRuntimeAdapter,
  createEmptyCadDocument, type CadPartDocument, type CadSketchId,
} from '../../src';

const oc = await initOpenCascade();
const runtime = new OpenCascadePartRuntime(oc);
const adapter = new OpenCascadePartRenderAdapter(runtime);
const app = new CadApplicationImpl(createEmptyCadDocument('part', { title: 'Уступ' }),
  new SolvedSketchPartRuntimeAdapter(runtime, new PlaneGCSSketchSolverRuntime()));
const doc = () => app.getDocument() as CadPartDocument;
async function run(command: Parameters<CadApplicationImpl['execute']>[0]) {
  const result = await app.execute(command);
  assert.ok(result.ok, command.id + ' ' + result.error?.message);
  return result.createdIds?.[0] as CadSketchId;
}
const rebuild = () => run({id:'document.rebuild', payload:{}});
const sketch = () => run({id:'sketch.create', payload:{support:'XY'}});

function checkWall(centerX: number, tip: number) {
  const { finalShape } = runtime as unknown as { finalShape: any };
  for (let i=0; ; i++) {
    const f = captureFace(oc, finalShape, i);
    assert.ok(f, 'the kernel must create a cylindrical wall');
    if (f.surf === 'cylinder' && Math.abs(f.centroid[0] - centerX) < .001) {
      assert.ok(Math.abs(f.centroid[2] - tip / 2) < .001, JSON.stringify(f.centroid));
      return;
    }
  }
}

try {
  await run({id:'feature.box',payload:{sizeX:60,sizeY:40,sizeZ:10}});
  const rect = await sketch();
  await run({id:'sketch.rectangle',payload:{sketchId:rect,origin:[20,-10],width:40,height:20}});
  await run({id:'feature.extrude',payload:{sketchId:rect,distance:10,reverse:true}});
  await rebuild();
  for (const [x, sign] of [[48,-1],[-20,1],[25,1],[30,-1],[60,0]] as const) {
    const id = await sketch();
    await run({id:'sketch.circle',payload:{sketchId:id,center:[x,0],diameter:6}});
    const source = () => {
      const profile = previewProfile(doc(),doc().sketches.find(s=>s.id===id)!,adapter.getRenderModel(doc()));
      assert.ok(profile);
      return profile;
    };
    const controls = {cutEnd:'blind',cutDistance:4,direction:'forward',distance:10} as const;
    const ghost = previewSpan(source(), true, controls);
    if (!sign) {
      assert.equal(ghost,null,'ambiguous footprint must not display a cut');
      continue;
    }
    assert.ok(ghost);
    assert.equal(ghost.start, sign < 0 ? -4 : 0);
    assert.equal(ghost.tip, sign*4);
    assert.equal(previewSpan(source(),true,{...controls,cutDistance:10}),null);
    const all = previewSpan(source(),true,{...controls,cutEnd:'through-all'});
    assert.equal(all?.length,20);
    await run({id:'feature.cutExtrude',payload:{sketchId:id,end:'blind',distance:4,anchor:'profile'}});
    await rebuild();
    checkWall(x,ghost.tip);
    const feature = doc().features.at(-1)!;
    const edited = previewSpan(source(),true,{...controls,editingId:feature.id,cutDistance:6});
    assert.equal(edited?.tip,sign*6);
    const legacy = structuredClone(doc());
    delete legacy.features.at(-1)!.parameters.anchor;
    assert.equal(previewSpan(previewProfile(legacy, legacy.sketches.at(-1)!,adapter.getRenderModel(doc()))!,
      true,{...controls,editingId:feature.id})?.tip,-4);
    assert.ok((await app.undo()).ok);
    await rebuild();
    console.log('blind cut, wall centroid and edit PASS',x,sign);
  }
} finally {
  app.dispose();
}
