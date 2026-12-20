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

// The positive half has a small, off-axis blind hole. A few regularly
// spaced sample rays can miss it, but the solid kernel must cut downwards.
async function interruptedStock() {
  const base = await sketch();
  await run({ id:'sketch.rectangle', payload:{sketchId:base,origin:[-30,-20],width:60,height:40} });
  await run({ id:'feature.extrude', payload:{sketchId:base,distance:20,symmetric:true} });
  await rebuild();
  const support = await app.captureReference({
    kind:'face',sourceFeatureId:doc().features[0]!.id,point:[2,3,10],semanticRole:'sketch-support-face',
  });
  const small = await run({ id:'sketch.create', payload:{support} });
  await run({ id:'sketch.circle', payload:{sketchId:small,center:[2,3],diameter:2} });
  await run({ id:'feature.cutExtrude', payload:{sketchId:small,end:'blind',distance:8,anchor:'support'} });
  await rebuild();
  const large = await sketch();
  await run({ id:'sketch.circle', payload:{sketchId:large,center:[0,0],diameter:18} });
  const source = previewProfile(doc(),doc().sketches.find(s=>s.id===large)!,adapter.getRenderModel(doc()));
  assert.ok(source);
  const ghost = previewSpan(source,true,{cutEnd:'blind',cutDistance:5,direction:'forward',distance:10});
  await run({ id:'feature.cutExtrude', payload:{sketchId:large,end:'blind',distance:5,anchor:'profile'} });
  await rebuild();
  checkWall(0,-5);
  console.log('off-axis pocket: kernel wall at -2.5, preview tip',ghost?.tip ?? null);
  assert.ok(ghost === null || ghost.tip === -5,'a blind cut must not point into the small pocket');
}

try {
  await interruptedStock();
  await app.replaceDocument(createEmptyCadDocument('part',{title:'Уступ'}));
  await run({id:'feature.box',payload:{sizeX:60,sizeY:40,sizeZ:10}});
  const rect = await sketch();
  await run({id:'sketch.rectangle',payload:{sketchId:rect,origin:[20,-10],width:40,height:20}});
  await run({id:'feature.extrude',payload:{sketchId:rect,distance:10,reverse:true}});
  await rebuild();
  for (const [x, sign] of [[48,-1],[-20,1],[25,1],[27.005,-1],[27.3,-1],[30,-1],[60,0]] as const) {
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
    if (x===27.3 || x===27.005) {
      const shorter = previewSpan(source(),true,{...controls,editingId:feature.id,cutDistance:2});
      assert.ok(!shorter || shorter.tip === -2,'never guess a positive cut across the edge');
    }
    const legacy = structuredClone(doc());
    delete legacy.features.at(-1)!.parameters.anchor;
    assert.equal(previewSpan(previewProfile(legacy, legacy.sketches.at(-1)!,adapter.getRenderModel(doc()))!,
      true,{...controls,editingId:feature.id})?.tip,-4);
    await run({id:'feature.cutExtrude',payload:{editId:feature.id,sketchId:id,end:'blind',distance:6}});
    await rebuild();
    checkWall(x,edited!.tip);
    assert.ok((await app.undo()).ok);
    assert.ok((await app.undo()).ok);
    await rebuild();
    console.log('blind cut, wall centroid and edit PASS',x,sign);
  }
} finally {
  app.dispose();
}
