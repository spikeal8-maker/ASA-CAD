import assert from 'node:assert/strict';
import initOpenCascade from '../../vendor/toubkal/node_modules/opencascade.js/dist/node.js';
import {
  CadApplicationImpl, OpenCascadePartRuntime, PlaneGCSSketchSolverRuntime, SolvedSketchPartRuntimeAdapter,
  createEmptyCadDocument, parseCadDocument, serializeCadDocument,
  type CadPartDocument, type CadSketchId,
} from '../../src';
import { OpenCascadePartRenderAdapter } from '../../src/runtime/OpenCascadePartRenderAdapter';
import { measureSolidFace } from '../../src/runtime/OpenCascadeMeasure';
import { commitEdgeBlend } from '../../src/web/PartEdgeBlend';
import { filletTarget } from '../../src/contracts/partFillet';

const oc = await initOpenCascade();
const round = 60 * (1 - Math.PI / 4);
const empty = () => createEmptyCadDocument('part', { title:'Скругления' });
function make(part = empty()) {
  return new CadApplicationImpl(part,
    new SolvedSketchPartRuntimeAdapter(new OpenCascadePartRuntime(oc), new PlaneGCSSketchSolverRuntime()));
}
type App = ReturnType<typeof make>;
const doc = (app:App) => app.getDocument() as CadPartDocument;
const saved = (app:App) => serializeCadDocument(doc(app));
function volume(app:App, expected:number) {
  const actual=app.getModelVolume();
  assert.ok(actual && Math.abs(actual-expected)<.001, `volume ${actual}, expected ${expected}`);
}
async function run(app:App, command:Parameters<App['execute']>[0]) {
  const result = await app.execute(command);
  assert.ok(result.ok,result.error?.message);
  return result.createdIds?.[0];
}
const rebuild = (app:App) => run(app,{id:'document.rebuild',payload:{}});
async function reopen(app:App, expected:number) {
  const part = parseCadDocument(saved(app));
  assert.equal(part.kind,'part');
  const copy = make(part);
  try {
    await rebuild(copy);
    volume(copy,expected);
    assert.equal(saved(copy),saved(app));
  } finally { copy.dispose(); }
}
type Point = [number,number,number];
async function blend(app:App, point:Point, size:number, kind:'fillet'|'chamfer'='fillet', success=true) {
  const sourceFeatureId = doc(app).features.at(-1)!.id;
  let message = '';
  const ok = await commitEdgeBlend(app,{kind:'edge',meshId:'test',sourceFeatureId,point},kind,size,
    text => {message=text;});
  assert.equal(ok,success,`${kind} ${size} at ${point}: ${message}`);
  if (!success) return;
  const ref=doc(app).stableReferences.at(-1)!;
  assert.equal(ref.ownerFeatureId,sourceFeatureId);
  assert.equal(ref.locator.kind,'edge');
  assert.deepEqual(doc(app).features.at(-1)?.inputReferences,[ref.id]);
}
async function create(app:App, base:string) {
  assert.equal(filletTarget(doc(app)),false);
  if(base==='box') await run(app,{id:'feature.box',payload:{sizeX:60,sizeY:40,sizeZ:10}});
  else if(base==='objects') await run(app,{id:'feature.objects',payload:{objects:[{
    id:'base',name:'Пластина',color:'#cc2211',z:0,
    shape:{kind:'box',x:0,y:0,width:60,length:40,height:10,wall:2,angle:0,cut:false},
  }]}});
  else {
    const sketchId = await run(app,{id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    await run(app,{id:'sketch.rectangle',payload:{sketchId,origin:[-30,-20],width:60,height:40}});
    await run(app,{id:'sketch.finish',payload:{sketchId}});
    await run(app,{id:'feature.extrude',payload:{sketchId,distance:10}});
  }
  await rebuild(app);
  assert.ok(app.getCommandAvailability('feature.fillet').enabled);
  assert.ok(filletTarget(doc(app)));
  volume(app,24000);
}
for (const base of ['box','extrude','objects']) {
  const app=make();
  try {
    await create(app,base);
    const original=saved(app);
    assert.equal((await app.execute({id:'feature.fillet',payload:{references:[],radius:1}})).ok,false);
    assert.equal(saved(app),original);
    // The short vertical edge's midpoint is closer, but the pick lies on the long edge.
    await blend(app,[-29,-20,10],1);
    assert.equal(doc(app).stableReferences[0].locator.length,60);
    volume(app,24000-round);
    const rounded=saved(app);
    assert.ok((await app.undo()).ok);
    assert.equal(saved(app),original,'Undo removes both the reference and its operation');
    if(base==='objects')assert.ok(app.getCommandAvailability('feature.objects').enabled);
    await reopen(app,24000);
    for(const radius of [Number.NaN,Number.POSITIVE_INFINITY,-1,0,1000]) {
      await blend(app,[0,-20,10],radius,'fillet',false);
      assert.equal(saved(app),original,'Failed operation must leave no reference');
      assert.ok(app.getState().canRedo);
    }
    assert.ok((await app.redo()).ok);
    assert.equal(saved(app),rounded);
    await reopen(app,24000-round);
    const bad=JSON.parse(rounded);
    bad.features.at(-1).parameters.radius=null;
    assert.throws(()=>parseCadDocument(bad),/Радиус/);
    bad.features.at(-1).parameters.radius=1;
    bad.stableReferences[0].locator.kind='face';
    assert.throws(()=>parseCadDocument(bad),/ребро/);
    await blend(app,[0,20,10],2);
    volume(app,24000-5*round);
    const beforeBevel=saved(app);
    await blend(app,[0,20,0],1,'chamfer');
    volume(app,24000-5*round-30);
    assert.ok((await app.undo()).ok);
    assert.equal(saved(app),beforeBevel);
    assert.ok((await app.redo()).ok);
    await blend(app,[0,-20,0],1);
    await reopen(app,24000-6*round-30);
    console.log('Edge blend, atomic undo, failure, redo and reload PASS',base);
  } finally { app.dispose(); }
}
const bore=make();
try {
  await create(bore,'box');
  const sketchId=await run(bore,{id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
  await run(bore,{id:'sketch.circle',payload:{sketchId,center:[0,0],diameter:6}});
  await run(bore,{id:'sketch.finish',payload:{sketchId}});
  await run(bore,{id:'feature.cutExtrude',payload:{sketchId,end:'through-all'}});
  await rebuild(bore);
  const drilled=24000-90*Math.PI;
  volume(bore,drilled);
  await blend(bore,[0,3,10],1);
  assert.equal(doc(bore).stableReferences[0].locator.curve,'circle');
  // Rotate the removed 1x1 corner minus a quarter disk around the bore axis.
  const rounded=drilled-2*Math.PI*(23/6-Math.PI);
  volume(bore,rounded);
  await blend(bore,[0,20,0],1);
  await reopen(bore,rounded-round);
  console.log('Bore rim, second edge and reload PASS');
} finally { bore.dispose(); }

const core = new OpenCascadePartRuntime(oc);
const cylinder = new CadApplicationImpl(empty(),core);
try {
  await run(cylinder,{id:'feature.objects',payload:{objects:[{
    id:'drum',name:'Цилиндр',color:'#cc2211',z:0,
    shape:{kind:'cylinder',x:0,y:0,width:24,length:24,height:24,wall:2,angle:0,cut:false},
  }]}});
  await rebuild(cylinder);
  const plain = saved(cylinder);
  const sourceFeatureId = doc(cylinder).features[0].id;
  const support = (point:Point) => ({kind:'face' as const,sourceFeatureId,point,semanticRole:'sketch-support-face'});
  const sketchOn = (point:Point) => cylinder.executeReferenced([support(point)],
    ([id]) => ({id:'sketch.create',payload:{support:id}}));
  const side:Point = [0,12,12], cap:Point = [0,0,24];
  await assert.rejects(cylinder.captureReference(support(side)),/Боковая поверхность цилиндра/);
  assert.equal(saved(cylinder),plain);
  const rejected = await sketchOn(side);
  assert.equal(rejected.ok,false);
  assert.match(rejected.error?.message ?? '',/плоский торец/);
  assert.equal(saved(cylinder),plain);
  const mismatched = await cylinder.executeReferenced([support(cap)],
    () => ({id:'sketch.create',payload:{support:'XY'}}));
  assert.equal(mismatched.ok,false);
  assert.equal(saved(cylinder),plain);
  assert.ok((await sketchOn(cap)).ok);
  const sketch = doc(cylinder).sketches[0];
  const face = doc(cylinder).stableReferences[0];
  assert.equal(face.locator.surf,'plane');
  assert.equal(sketch.support,face.id);
  const withSketch = saved(cylinder);
  assert.ok((await cylinder.undo()).ok);
  assert.equal(saved(cylinder),plain,'Undo must remove the sketch and its support together');
  assert.equal((await sketchOn(side)).ok,false);
  assert.ok(cylinder.getState().canRedo);
  assert.ok((await cylinder.redo()).ok);
  assert.equal(saved(cylinder),withSketch);
  assert.ok((await cylinder.undo()).ok);
  assert.equal(saved(cylinder),plain);
  console.log('Sketch on a planar cylinder end, invalid curved support, atomic undo and redo PASS');
  // Selecting an edge after display tessellation used to store the polygon perimeter.
  assert.ok(new OpenCascadePartRenderAdapter(core).getRenderModel(doc(cylinder)));
  await blend(cylinder,[0,12,24],2);
  const reference=doc(cylinder).stableReferences[0].locator;
  assert.equal(reference.curve,'circle');
  assert.ok(Math.abs(Number(reference.length)-24*Math.PI)<1e-6,'Circle length '+reference.length);
  const legacy=JSON.parse(saved(cylinder));
  legacy.stableReferences[0].locator.length=75.29701947888412; // Ø24 as saved by the previous browser build.
  for(const source of [saved(cylinder),JSON.stringify(legacy)]) {
    const runtime=new SolvedSketchPartRuntimeAdapter(new OpenCascadePartRuntime(oc),new PlaneGCSSketchSolverRuntime());
    const copy=new CadApplicationImpl(parseCadDocument(source),runtime);
    try {
      await rebuild(copy);
      const shape=runtime.getMeasurementShape();
      for(const [z,r] of [[24,10],[0,12]]) {
        const cap=measureSolidFace(shape,{point:[0,0,z]});
        assert.ok(Math.abs(cap.area-Math.PI*r*r)<1e-6,'Unexpected cap at z='+z);
      }
      assert.deepEqual(JSON.parse(saved(copy)),JSON.parse(source));
    } finally { copy.dispose(); }
  }
  console.log('Rendered circle, exact and legacy edge references replay on correct cap PASS');
} finally { cylinder.dispose(); }
