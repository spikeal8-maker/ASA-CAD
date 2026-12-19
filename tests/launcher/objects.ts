import assert from 'node:assert/strict';
import initOpenCascade from '../../vendor/toubkal/node_modules/opencascade.js/dist/node.js';
import {
  CadApplicationImpl, OpenCascadePartRuntime, PlaneGCSSketchSolverRuntime, SolvedSketchPartRuntimeAdapter,
  createEmptyCadDocument, parseCadDocument, serializeCadDocument,
} from '../../src';
import { primitiveKinds, architectureKinds, type PrimitiveKind } from '../../src/contracts/primitive';
import type { Item, Block, Collection } from '../../src/contracts/objects';
const oc = await initOpenCascade();
function create() {
  return new CadApplicationImpl(createEmptyCadDocument('part', { title: 'Замок' }),
    new SolvedSketchPartRuntimeAdapter(new OpenCascadePartRuntime(oc), new PlaneGCSSketchSolverRuntime()));
}
const app=create();
const obj=(kind:PrimitiveKind,id:string):Block=>({id,name:kind,color:'#e91d2d',z:5,
 shape:{kind,x:3,y:5,height:20,width:20,length:8,wall:4,angle:0,cut:false}});
async function build(...objects:Item[]){
 const change=await app.execute({id:'feature.objects',payload:{objects}});
 assert.ok(change.ok,change.error?.message);
 const rebuild=await app.execute({id:'document.rebuild',payload:{}});
 assert.ok(rebuild.ok,rebuild.error?.message);
 const volume=app.getModelVolume()!;
 assert.ok(volume>0);
 return volume;
}
for(const kind of [...primitiveKinds,...architectureKinds]){
 console.log(kind,await build(obj(kind,'a')));
}
const a=obj('box','a'),b=obj('arch','b');
b.shape.cut=true;b.shape.width=8;b.shape.height=12;b.shape.length=10;
const group:Collection={id:'wall',name:'Ворота',color:'#dde2e4',children:[a,b],mode:'union'};
assert.ok(Math.abs(await build(a,b)-3200)<.001);
const volume=await build(group);
assert.ok(Math.abs(volume-(3200-8*(64+8*Math.PI)))<.001);
const saved=serializeCadDocument(app.getDocument());
const copy=create();
await copy.replaceDocument(parseCadDocument(saved));
assert.ok(Math.abs(copy.getModelVolume()!-volume)<.001);
b.shape.cut=false;
assert.ok(Math.abs(await build({...group,mode:'common'})-(3200-volume))<.001);
assert.ok((await app.undo()).ok);
assert.equal(serializeCadDocument(app.getDocument()),saved);
assert.ok((await app.redo()).ok);
assert.ok(!(await app.execute({id:'feature.objects',payload:{objects:[a,a]}})).ok);
app.dispose();copy.dispose();
console.log('PASS objects');
