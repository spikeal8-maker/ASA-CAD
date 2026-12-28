import './field-geometry';
import {objectChanges} from '../../src/web/vassalite/ObjectChanges';
import {verifyWalls} from './wall-links';
import {verifyDetails} from './shape-details';
import {dialAt} from '../../src/web/vassalite/GripMotion';
import {atGrip,grips,planeBounds,resizeProfile,sizing,stretching} from '../../src/web/vassalite/Stretch';
import { support } from '../../src/web/vassalite/PlaneContact';
import { solidKinds } from '../../src/contracts/formProfiles';
import { spin,identity,faceFrame,apply } from '../../src/contracts/spatial';
import { rigid,regenerate,replaceSource } from '../../src/web/vassalite/spatialItems';
import { OpenCascadePartRenderAdapter } from '../../src/runtime/OpenCascadePartRenderAdapter';
import { projectDrawing } from '../../src/application/drawingViews';
import { align, reshape, extent, measurements, objectScene, pivot, transform } from '../../src/web/vassalite/arrange';
import assert from 'node:assert/strict';
import initOpenCascade from '../../vendor/toubkal/node_modules/opencascade.js/dist/node.js';
import {
  CadApplicationImpl, OpenCascadePartRuntime, PlaneGCSSketchSolverRuntime, SolvedSketchPartRuntimeAdapter,
  createEmptyCadDocument, parseCadDocument, serializeCadDocument,
} from '../../src';
import { primitiveKinds, architectureKinds, type PrimitiveKind } from '../../src/contracts/primitive';
import type { Item, Block, Collection } from '../../src/contracts/objects';
// A tall block tipped about X has a base far from its global Z axis.
const dial=dialAt(10,{center:[0,0,40],base:[0,40,40],axes:spin(identity[0],90),size:[20,20,80]},
  ([x,y])=>[500+5*x,320-5*y],1000,640);
assert.deepEqual(dial.center,[500,320]);
const oc = await initOpenCascade();
function create() {
  return new CadApplicationImpl(createEmptyCadDocument('part', { title: 'Замок' }),
    new SolvedSketchPartRuntimeAdapter(new OpenCascadePartRuntime(oc), new PlaneGCSSketchSolverRuntime()));
}
const app=create();
const obj=(kind:PrimitiveKind,id:string):Block=>({id,name:kind,color:'#e91d2d',z:5,
 shape:{kind,x:3,y:5,height:20,width:20,length:8,wall:4,angle:0,cut:false}});
// Nudging the first entry must not reorder the list or the saved operands.
{
  const original=[obj('box','left'),obj('box','middle'),obj('box','right')];
  const edited=transform(original[0],{x:1});
  const session=create();
  let saved:Promise<void>|undefined;
  const props={app:session,doc:session.getDocument(),busy:false,setNotice:()=>{},run:(fn:()=>Promise<void>)=>{saved=fn();}};
  const ops=objectChanges(props as unknown as Parameters<typeof objectChanges>[0],
    original,[original[0]],original.slice(1),false,true,()=>{});
  ops.change([edited],'Move');
  await saved;
  const part=session.getDocument();
  assert.ok(part.kind==='part');
  assert.deepEqual(part.features[0].parameters.objects,[edited,original[1],original[2]]);
  // An old gesture finishing after undo must not change the restored document.
  assert.ok((await session.undo()).ok);
  ops.change([edited],'Move');
  await saved;
  const restored=session.getDocument();
  assert.ok(restored.kind==='part');
  assert.equal(restored.features.length,0);
  session.dispose();
}
async function build(...objects:Item[]){
 const change=await app.execute({id:'feature.objects',payload:{objects}});
 assert.ok(change.ok,change.error?.message);
 const rebuild=await app.execute({id:'document.rebuild',payload:{}});
 assert.ok(rebuild.ok,rebuild.error?.message);
 const volume=app.getModelVolume()!;
 assert.ok(volume>0);
 return volume;
}
await verifyDetails(build);
for(const kind of [...primitiveKinds,...architectureKinds]){
 console.log(kind,await build(obj(kind,'a')));
}
for(const kind of ['cylinder','sphere','cone','tube','dome','torus'] as const){
  const solid=obj(kind,'oval');
  const original=await build(solid);
  const h=kind==='torus'?4:kind==='dome'?10:20;
  const next=await build({...solid,shape:{...solid.shape,independent:true,length:30,height:h*2}});
  console.log('axial',kind,next/original);
  assert.ok(Math.abs(next/original-3)<.00001);
}
{
  const sphere=obj('sphere','elongated');
  const oval=stretching(sizing([sphere],new Map()),5,[20,60,20]).resize(sphere);
  const v=Math.SQRT1_2;
  assert.ok(Math.abs(support(oval,[0,v,v],new Map())-(40*v-Math.sqrt(500)))<1e-7);
  const arch=obj('arch','vault');
  const wide=stretching(sizing([arch],new Map()),4,[50,8,20]).resize(arch);
  assert.ok(Math.abs((await build(wide))/(await build(arch))-2.5)<1e-5);
  assert.ok(Math.abs(support(wide,[v,0,-v],new Map())-(18*v-15*v-Math.sqrt(362.5)))<1e-7);
}
for(const kind of solidKinds){
 if(kind!=='text')assert.ok(await build(obj(kind,'p'))>0);
}
const mark=obj('text','mark');
mark.shape.text='О';
mark.shape.outlines=[{outline:[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]],
 holes:[[[-.25,-.25],[-.25,.25],[.25,.25],[.25,-.25]]]}];
assert.ok(Math.abs(await build(mark)-2400)<.001);
{
// V = area at the contact radius × depth × (1 ± depth / 2R).
const shell={...mark,shape:{...mark.shape,height:2,wrapRadius:30}};
assert.ok(Math.abs(await build(shell)-248)<.001);
const cylinder=obj('cylinder','base');
cylinder.shape.width=60;
const contact={...shell,z:15,shape:{...shell.shape,y:-25,basis:faceFrame([0,0,0],[0,-1,0]).axes}};
const relief=resizeProfile(contact,0,30);
assert.deepEqual(relief.shape,{...contact.shape,width:30});
assert.equal(relief.z,contact.z);
const drum=await build(cylinder);
const embossed:Collection={id:'tag',name:'Оттиск',color:'#009fd7',children:[cylinder,relief],mode:'union'};
assert.ok(Math.abs(await build(embossed)-drum-372)<.01);
const reopened=create();
await reopened.replaceDocument(parseCadDocument(serializeCadDocument(app.getDocument())));
assert.ok(Math.abs(reopened.getModelVolume()!-drum-372)<.01);
reopened.dispose();
await verifyWalls(cylinder,relief,build);
relief.shape.cut=true;
assert.ok(Math.abs(await build(embossed)-drum+348)<.01);
const turnedBox=obj('box','tilted');
turnedBox.shape.basis=spin(identity[1],45);
const world=planeBounds([turnedBox],new Map(),identity);
const longer=stretching(world,4,[40,8,world.size[2]]).resize(turnedBox);
assert.ok(Math.abs(await build(longer)-3200*Math.SQRT2)<.001);
}
for(const part of [mark,obj('crystal','stone'),obj('quarter','segment')]){
  const flipped=reshape(part,{x:0,y:0,z:0},1,'x');
  assert.equal(flipped.shape?.flip,true);
  assert.ok(Math.abs(await build(flipped)-await build(part))<.001);
}
mark.shape.basis=faceFrame([0,0,0],[0,-1,0]).axes;
assert.ok(Math.abs(await build(mark)-2400)<.001);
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
for(const kind of solidKinds){
  const sample=kind==='text'?{...mark,shape:{...mark.shape,basis:identity}}:obj(kind,'span');
  const b=(await frame(sample)).bounds;
  const xyz=[b.minX,b.minY,b.minZ,b.maxX,b.maxY,b.maxZ].map(n=>+n.toFixed(4));
  assert.deepEqual(xyz,[-7,1,5,13,9,25],kind);
}
const ball=obj('sphere','ball');
Object.assign(ball.shape,{width:90,x:80,y:0});
ball.z=15;
const meshes=new Map((await frame(ball)).meshes.map(m=>[m.meshId,m]));
assert.equal(support(ball,[1,0,0],meshes),35);
assert.equal(support(ball,[-1,0,0],meshes),-125);
assert.equal(support(ball,[.6,0,.8],meshes),51);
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
for(const [i,dimensions] of [[0,[60,10,40]],[1,[10,40,60]],[2,[40,60,10]]] as const){
  const view=await frame(rigid(stock,[0,0,0],spin(identity[i],90),[0,0,0]));
  const b=view.bounds;
  assert.deepEqual([b.maxX-b.minX,b.maxY-b.minY,b.maxZ-b.minZ].map(Math.round),dimensions);
}
const row=regenerate({...group,id:'row',mode:'group',children:[stock]},
  {kind:'linear',step:[70,0,0],count:2,stride:1});
// The local contact frame of a linked group turns with its source.
for(const picked of [[row],row.children]){
  const start=sizing(picked,new Map());
  const rotation=spin(identity[2],30);
  const next=picked.map(c=>rigid(c,[0,0,0],rotation,[0,0,0]));
  const scene=await frame(...next);
  const turned=sizing(next,measurements(scene),new Map(scene.meshes.map(m=>[m.meshId,m])));
  assert.deepEqual(turned.size.map(Math.round),[130,40,10]);
  for(const grip of grips.slice(0,4)){
    const corner=apply(rotation,atGrip(start,grip));
    assert.ok(atGrip(turned,grip).every((n,i)=>Math.abs(n-corner[i])<1e-5));
  }
}
const matrix=regenerate({...group,id:'matrix',mode:'group',children:[row]},
  {kind:'linear',step:[0,50,0],count:3,stride:1});
const wide=replaceSource(matrix,stock.id,source=>({...stock,shape:{...stock.shape,width:66}}));
const resized=replaceSource(wide,'row',source=>regenerate(source as Collection,
  {kind:'linear',step:[80,0,0],count:2,stride:1}));
assert.equal((await frame(resized)).meshes.length,6);
assert.equal(Math.round((await frame(resized)).bounds.maxX),113);
const ring=regenerate({...row,children:[transform(stock,{x:100})]},
  {kind:'circular',origin:[0,0,0],axis:[0,0,1],angle:90,stride:1,count:4});
assert.equal((await frame(ring)).meshes.length,4);
assert.equal(Math.round((await frame(ring)).bounds.minY),-130);
const reopened=parseCadDocument(serializeCadDocument(editor.getDocument()));
assert.equal(reopened.kind,'part');
if(reopened.kind==='part')assert.deepEqual(reopened.features[0].parameters.objects,[ring]);
editor.dispose();
console.log('PASS objects');
