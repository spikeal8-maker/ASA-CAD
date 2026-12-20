import assert from 'node:assert/strict';
import initOpenCascade from '../../vendor/toubkal/node_modules/opencascade.js/dist/node.js';
import { captureFace } from '../../vendor/toubkal/src/services/StableRef';
import {
  CadApplicationImpl, OpenCascadePartRuntime, PlaneGCSSketchSolverRuntime, SolvedSketchPartRuntimeAdapter,
  createEmptyCadDocument, parseCadDocument, serializeCadDocument, type CadPartDocument, type CadSketchId,
} from '../../src';

const oc=await initOpenCascade();
function fixture(doc=createEmptyCadDocument('part',{title:'Смещение грани с отверстием'})){
  const core=new OpenCascadePartRuntime(oc);
  const app=new CadApplicationImpl(doc,new SolvedSketchPartRuntimeAdapter(core,new PlaneGCSSketchSolverRuntime()));
  return {core,app};
}
type App=CadApplicationImpl;
type Point=[number,number,number];
const doc=(app:App)=>app.getDocument() as CadPartDocument;
const last=(app:App)=>doc(app).features.at(-1)!;
const saved=(app:App)=>serializeCadDocument(app.getDocument());
const rebuild=(app:App)=>run(app,{id:'document.rebuild',payload:{}});
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-4,a+' != '+b);

async function run(app:App,command:Parameters<App['execute']>[0]){
  const result=await app.execute(command);
  assert.ok(result.ok,result.error?.message);
  return result.createdIds?.[0];
}
function sweep(app:App,point:Point,offset:number){
  return app.executeReferenced([{
    kind:'face',sourceFeatureId:last(app).id,point,semanticRole:'offset-face',
  }],references=>({id:'feature.facePrism',payload:{offset,references}}));
}
async function plate(app:App,kind:string){
  await run(app,{id:'feature.box',payload:{sizeX:60,sizeY:40,sizeZ:10}});
  const sketchId=await run(app,{id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
  await run(app,{id:'sketch.circle',payload:{sketchId,center:[0,0],diameter:10}});
  await run(app,{id:'sketch.finish',payload:{sketchId}});
  await run(app,{id:'feature.cutExtrude',payload:{sketchId,end:'through-all'}});
  await rebuild(app);
  const result=await app.executeReferenced([{
    kind:'edge',sourceFeatureId:last(app).id,point:[30,20,5],semanticRole:'blend',
  }],references=>kind==='fillet'?{id:'feature.fillet',payload:{references,radius:2}}
    :{id:'feature.chamfer',payload:{references,distance:2}});
  assert.ok(result.ok,result.error?.message);
  await rebuild(app);
}
function verify({app,core}:ReturnType<typeof fixture>,area:number,bottom:number,top:number){
  const bounds=core.getLastAnalysis()!.bounds;
  near(bounds.minZ,bottom);near(bounds.maxZ,top);
  const h=top-bottom;
  near(app.getModelVolume()!,area*h);
  const shape=(core as unknown as {finalShape:unknown}).finalShape;
  let bore=0;
  for(let i=0;;i++){
    const face=captureFace(oc,shape,i);
    if(!face)break;
    if(face.surf==='cylinder'&&Math.abs(face.radius!-5)<1e-6)bore+=face.area;
  }
  near(bore,2*Math.PI*5*h);
}
for(const kind of ['fillet','chamfer']){
  const test=fixture();
  const {app}=test;
  const area=60*40-Math.PI*25-(kind==='fillet'?4-Math.PI:2);
  try{
    await plate(app,kind);
    verify(test,area,0,10);
    const before=saved(app);
    const top:Point=[15,0,10];
    const added=await sweep(app,top,3);
    assert.ok(added.ok,added.error?.message);
    await rebuild(app);
    verify(test,area,0,13);
    assert.equal(last(app).type,'face-prism');
    assert.deepEqual(last(app).inputReferences,[doc(app).stableReferences.at(-1)!.id]);
    assert.equal(doc(app).features.length,4);
    assert.ok((await app.undo()).ok);
    assert.equal(saved(app),before);
    for(const [point,offset] of [[top,0],[[5,0,5],2]] as [Point,number][]){
      assert.equal((await sweep(app,point,offset)).ok,false);
      assert.equal(saved(app),before);
      assert.ok(app.getState().canRedo);
    }
    assert.ok((await app.redo()).ok);
    verify(test,area,0,13);
    assert.ok((await sweep(app,[15,0,0],-2)).ok);
    await rebuild(app);
    verify(test,area,2,13);
    const state=saved(app);
    const bad=JSON.parse(state);
    bad.features.at(-1).parameters.offset=0;
    assert.throws(()=>parseCadDocument(bad),/смещение/);
    const loaded=parseCadDocument(state);
    assert.equal(loaded.kind,'part');
    const copy=fixture(loaded);
    try{
      await rebuild(copy.app);
      verify(copy,area,2,13);
      assert.equal(saved(copy.app),state);
      assert.ok((await sweep(copy.app,[15,0,13],-99)).ok);
      assert.equal((await copy.app.execute({id:'document.rebuild',payload:{}})).ok,false);
      assert.ok((await copy.app.discardLastChange()).ok);
      assert.equal(saved(copy.app),state);
      verify(copy,area,2,13);
    }finally{copy.app.dispose();}
    console.log('PASS face prism after',kind,'through bore, volume, undo/redo, reopen and failed cut');
  }finally{app.dispose();}
}
