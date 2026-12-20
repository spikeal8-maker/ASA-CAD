import assert from 'node:assert/strict';
import initOpenCascade from '../../vendor/toubkal/node_modules/opencascade.js/dist/node.js';
import { captureFace } from '../../vendor/toubkal/src/services/StableRef';
import {
  CadApplicationImpl, OpenCascadePartRuntime, PlaneGCSSketchSolverRuntime, SolvedSketchPartRuntimeAdapter,
  createEmptyCadDocument, parseCadDocument, serializeCadDocument,
  type CadPartDocument, type CadSketchId,
} from '../../src';
import { commitFullFillet } from '../../src/web/PartEdgeBlend';

const oc=await initOpenCascade();
const part=()=>createEmptyCadDocument('part',{title:'Полное скругление'});
function create(doc=part()) {
  const core=new OpenCascadePartRuntime(oc);
  return {core,app:new CadApplicationImpl(doc,
    new SolvedSketchPartRuntimeAdapter(core,new PlaneGCSSketchSolverRuntime()))};
}
type Fixture=ReturnType<typeof create>;
type App=Fixture['app'];
type Point=[number,number,number];
const upper:Point=[0,0,10], lower:Point=[0,0,0], right:Point=[30,0,5], left:Point=[-30,0,5];
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<.0001,`${a} ≠ ${b}`);
const doc=(app:App)=>app.getDocument() as CadPartDocument;
const saved=(app:App)=>serializeCadDocument(doc(app));
async function run(app:App,command:Parameters<App['execute']>[0]) {
  const result=await app.execute(command);
  assert.ok(result.ok,result.error?.message);
  return result.createdIds?.[0];
}
const rebuild=(app:App)=>run(app,{id:'document.rebuild',payload:{}});
async function model(app:App,base:string) {
  if(base==='box')await run(app,{id:'feature.box',payload:{sizeX:60,sizeY:40,sizeZ:10}});
  else if(base==='objects') await run(app,{id:'feature.objects',payload:{objects:[{
    id:'base',name:'Пластина',color:'#cc2211',z:0,
    shape:{kind:'box',x:0,y:0,width:60,length:40,height:10,wall:2,angle:0,cut:false},
  }]}});
  else {
    const sketchId=await run(app,{id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    await run(app,{id:'sketch.rectangle',payload:{sketchId,origin:[-30,-20],width:60,height:40}});
    await run(app,{id:'sketch.finish',payload:{sketchId}});
    await run(app,{id:'feature.extrude',payload:{sketchId,distance:10}});
  }
  await rebuild(app);
  near(app.getModelVolume()!,24000);
}
async function round(app:App, points:Point[], ok=true) {
  const sourceFeatureId=doc(app).features.at(-1)!.id;
  let message='';
  const built=await commitFullFillet(app,points.map(point=>({
    kind:'face',meshId:'test',point,sourceFeatureId,
  })),text=>{message=text;});
  assert.equal(built,ok,message);
  if(!ok)assert.match(message,/[а-яА-Я]/);
}
function verify({app,core}:Fixture,h=10) {
  const r=h/2;
  near(app.getModelVolume()!,40*(60*h-r*r*(2-Math.PI/2)));
  const shape=(core as unknown as {finalShape:unknown}).finalShape;
  const faces=Array.from({length:8},(_,i)=>captureFace(oc,shape,i)).filter(f=>!!f);
  assert.equal(faces.length,6,'flat end must disappear');
  const cylinder=faces.filter(f=>f.surf==='cylinder');
  assert.equal(cylinder.length,1);
  near(cylinder[0].radius!,r);
  near(cylinder[0].area,Math.PI*r*40);
  assert.equal(faces.filter(f=>f.surf==='plane'&&f.centroid[0]>29.999).length,0);
  const feature=doc(app).features.at(-1)!;
  assert.equal(feature.type,'full-fillet');
  assert.deepEqual(feature.inputReferences,doc(app).stableReferences.map(ref=>ref.id));
  assert.equal(feature.inputReferences.length,3);
}
for(const base of ['box','extrude','objects']) {
  const fixture=create();
  const {app}=fixture;
  try {
    await model(app,base);
    const initial=saved(app);
    const choices=[upper,right,lower];
    for(const order of ['012','021','102','120','201','210']){
      await round(app,Array.from(order,n=>choices[+n]));
      verify(fixture);
      assert.ok((await app.undo()).ok);
      assert.equal(saved(app),initial,'one undo must remove the operation and all three references');
    }
    // Repeated face, no opposed pair, and insufficient material for an R30 cut.
    for(const picks of [[upper,right,upper],[upper,right,[0,20,5]],[left,right,upper]] as Point[][]) {
      await round(app,picks,false);
      assert.equal(saved(app),initial);
      near(app.getModelVolume()!,24000);
      assert.ok(app.getState().canRedo);
    }
    assert.ok((await app.redo()).ok);
    verify(fixture);
    const json=saved(app);
    const bad=JSON.parse(json);
    bad.features.at(-1).inputReferences.pop();
    assert.throws(()=>parseCadDocument(bad),/грани/);
    for(const h of base==='objects'?[10]:[10,12]) {
      const loaded=parseCadDocument(json);
      assert.equal(loaded.kind,'part');
      if(h!==10)loaded.features[0].parameters.distance=h;
      const reopened=create(loaded);
      try {
        await rebuild(reopened.app);
        verify(reopened,h);
        if(h===10)assert.equal(saved(reopened.app),json);
      }finally{reopened.app.dispose();}
    }
    console.log('Full round, six pick orders, invalid inputs, atomic undo/redo and replay PASS',base);
  }finally{app.dispose();}
}
