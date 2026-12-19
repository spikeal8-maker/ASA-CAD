import { OpenCascadePartRenderAdapter } from '../../src/runtime/OpenCascadePartRenderAdapter';
import { projectDrawing } from '../../src/application/drawingViews';
import { align, extent, measurements, objectScene, pivot, transform } from '../../src/web/vassalite/arrange';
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

const kernel=new OpenCascadePartRuntime(oc);
const render=new OpenCascadePartRenderAdapter(kernel);
const draft=createEmptyCadDocument('part',{title:'Габариты'});
assert.equal(draft.kind,'part');
if(draft.kind!=='part')throw Error();
const editor=new CadApplicationImpl(draft,kernel);
async function frame(...objects:Item[]){
  const result=await editor.execute({id:'feature.objects',payload:{objects}});
  assert.ok(result.ok,result.error?.message);
  assert.ok((await editor.execute({id:'document.rebuild',payload:{}})).ok);
  return render.getRenderModel(editor.getDocument())!;
}
const stock=obj('box','stock'),tool=obj('box','tool');
stock.z=tool.z=0;
Object.assign(stock.shape,{x:0,y:0,width:60,length:40,height:10});
Object.assign(tool.shape,{cut:true,x:80,y:0,width:10,length:10,height:10});
const loose=await frame(stock,tool);
assert.equal(loose.meshes.length,1);
assert.equal(loose.bounds.maxX,30);
assert.equal(objectScene(loose)!.bounds.maxX,85);
assert.equal(projectDrawing(loose,'top',[0,0],5,0).length,1);
assert.equal(projectDrawing(loose,'section',[0,0],5,0).length,1);
assert.equal((await frame(tool)).meshes.length,0);
tool.z=-1;
Object.assign(tool.shape,{x:0,width:70,length:50,height:6});
const trimmed={...group,children:[stock,tool]};
const exact=measurements(await frame(trimmed));
assert.equal(pivot([trimmed],exact).z,5);
assert.equal((await frame(transform(trimmed,{z:-5}))).bounds.minZ,0);
Object.assign(tool.shape,{x:18,width:24,height:14});
const reference=transform(stock,{x:70},0,undefined,true);
const input=[trimmed,reference];
const resolved=measurements(await frame(...input));
assert.equal(extent(trimmed,resolved).x[1],6);
const output=align(input,'x',2,resolved);
const moved=measurements(await frame(...output));
assert.equal(extent(trimmed,moved).x[1],100);
editor.dispose();
console.log('PASS objects');
