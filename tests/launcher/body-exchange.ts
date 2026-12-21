import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import initOpenCascade from '../../vendor/toubkal/node_modules/opencascade.js/dist/node.js';
import {CadApplicationImpl,OpenCascadePartRuntime,createEmptyCadDocument,parseCadDocument,serializeCadDocument} from '../../src';
import {OpenCascadePartRenderAdapter} from '../../src/runtime/OpenCascadePartRenderAdapter';
import {objectsOf,validateObjects,type Block} from '../../src/contracts/objects';
import {importBodies,placeBodies,readBodyFile} from '../../src/application/BodyImport';
import {readMesh} from '../../src/application/MeshReader';
import {binaryStl} from '../../src/web/fusion/binaryStl';
import {objFile} from '../../src/web/exchange/objFile';
import type {CadPartDocument} from '../../src/contracts/document';

const oc=await initOpenCascade();
const runtime=new OpenCascadePartRuntime(oc),render=new OpenCascadePartRenderAdapter(runtime);
const app=new CadApplicationImpl(createEmptyCadDocument('part'),runtime);
const part=()=>app.getDocument() as CadPartDocument;
const snapshot=()=>JSON.stringify(part());
const items=()=>objectsOf(part()) as Block[];
const rebuild=async()=>{
  const res=await app.execute({id:'document.rebuild',payload:{}});
  assert.ok(res.ok,res.error?.message);
};
const volume=(v:number,tolerance=1e-5)=>{
  const actual=runtime.getLastAnalysis()!.volume;
  assert.ok(Math.abs(v-actual)<tolerance,'volume '+actual+' vs '+v);
};
const sample=async(name:string)=>new File([new Uint8Array(await readFile(new URL('./models/'+name,import.meta.url)))],name);
const pyramid=await readBodyFile(await sample('pyramid.stl'));
const wedge=await readBodyFile(await sample('wedge.obj'));
const spacer=await readBodyFile(await sample('spacer.step'),render);
assert.deepEqual(pyramid.bounds,{minX:-32,minY:-10,minZ:2,maxX:-12,maxY:10,maxZ:17});
assert.equal(wedge.bodies[0].shape.width,24);
assert.equal(spacer.bodies[0].shape.width,30);
const blank=snapshot();
await importBodies(app,part(),blank,placeBodies([pyramid,wedge],false));
volume(3920);
assert.equal(items().length,2);
await assert.rejects(()=>importBodies(app,part(),blank,spacer.bodies),/изменился/);
volume(3920);
assert.ok((await app.undo()).ok);
assert.equal(part().features.length,0);
assert.ok((await app.redo()).ok);
volume(3920);

const meshes=render.getRenderModel(part())!.meshes;
const appearance=structuredClone(items());
appearance[0].color='#cb4022';
appearance[0].name='Корпус';
const solids=runtime.objects.entries.map(e=>e.shape);
assert.ok((await app.execute({id:'feature.objects',payload:{objects:appearance}})).ok);
await rebuild();
volume(3920);
const painted=render.getRenderModel(part())!.meshes;
assert.equal(painted[0].color,appearance[0].color);
assert.ok(runtime.objects.entries.every((e,i)=>solids[i]===e.shape));
assert.ok(painted.every((mesh,i)=>mesh.positions===meshes[i].positions));
assert.ok((await app.undo()).ok);
assert.equal(render.getRenderModel(part())!.meshes[0].color,items()[0].color);
const stl=await binaryStl(meshes,'mm').arrayBuffer();
new Uint8Array(stl).set(new TextEncoder().encode('solid binary'));
const obj=await objFile(meshes.map((mesh,i)=>({mesh,name:items()[i].name})),'mm').arrayBuffer();
for(const [bytes,format] of [[stl,'stl'],[obj,'obj']] as const){
  const models=await readBodyFile(new File([bytes],'pair.'+format));
  assert.equal(models.bodies.length,2);
  assert.equal((await app.execute({id:'feature.objects',payload:{objects:models.bodies}})).ok,true);
  await rebuild();
  volume(3920);
}
const only=render.exportStep(part(),[items()[1].id]);
const one=await readBodyFile(new File([new Uint8Array(only)],'single.stp'),render);
for(const k of Object.keys(wedge.bounds) as (keyof typeof wedge.bounds)[])
  assert.ok(Math.abs(one.bounds[k]-wedge.bounds[k])<1e-7,k);
await importBodies(app,part(),snapshot(),placeBodies([spacer],false));
const sleeve=12*Math.PI*(15**2-6**2);
volume(3920+sleeve);
const changed=structuredClone(items());
changed[0].shape.width*=2;
changed[0].shape.angle=90;
changed[0].shape.flip=true;
changed[2].shape.x=60;
changed[2].shape.width*=2;
assert.ok((await app.execute({id:'feature.objects',payload:{objects:changed}})).ok);
await rebuild();
volume(5920+sleeve*2,.01);
const native=serializeCadDocument(part());
await app.replaceDocument(parseCadDocument(native));
await rebuild();
assert.equal(serializeCadDocument(part()),native);
volume(5920+sleeve*2,.01);
const step=render.exportStep(part(),items().map(i=>i.id));
const again=await readBodyFile(new File([new Uint8Array(step)],'result.step'),render);
assert.ok((await app.execute({id:'feature.objects',payload:{objects:again.bodies}})).ok);
await rebuild();
volume(5920+sleeve*2,.05);

const before=snapshot();
const corrupt=structuredClone(wedge.bodies);
const source=corrupt[0].shape.source!;
if(source.format==='step')throw Error('expected OBJ');
source.indices[0]=9000;
await assert.rejects(()=>importBodies(app,part(),before,corrupt));
assert.equal(snapshot(),before);
assert.throws(()=>readMesh(stl.slice(0,-1),'stl'));
const txt=await (await sample('pyramid.stl')).text();
await assert.rejects(()=>readBodyFile(new File([txt.replace(/facet normal[\s\S]*?endfacet/,'')],'open.STL')),/замкнут/);
await assert.rejects(()=>readBodyFile(new File([txt.replace('-32','NaN')],'bad.stl')));
await assert.rejects(()=>readBodyFile(new File(['v 0 0 0\nl 1 2'],'line.obj')),/элемент OBJ/);
await assert.rejects(()=>readBodyFile(new File(['ISO-10303-21;'],'broken.step'),render),/STEP/);
const many=Array.from({length:100},(_,i)=>({...wedge,bodies:[{...wedge.bodies[0],id:'w'+i}]}));
const arranged=placeBodies(many,true);
validateObjects(arranged);
assert.equal(new Set(arranged.map(o=>[o.shape.x,o.shape.y].join())).size,100);
assert.ok((await app.execute({id:'feature.objects',payload:{objects:arranged}})).ok);
await rebuild();
volume(100*1920);
assert.equal(render.getRenderModel(part())?.meshes.length,100);
// A sloping OBJ tool passes through both faces of a 40 × 30 × 10 block.
// At mid-height it removes 12 × 16, linearly decreasing towards the top.
const cutter=structuredClone(wedge.bodies[0]);
cutter.shape.cut=true;
cutter.z=-1;
cutter.shape.height=12;
const plate:Block={id:'plate',name:'Plate',color:'#6284ac',z:0,
  shape:{kind:'box',width:40,length:30,height:10,x:12,y:8,angle:0,cut:false,wall:1}};
assert.ok((await app.execute({id:'feature.objects',payload:{objects:[{
  id:'result',name:'Result',color:'#6284ac',mode:'union',children:[plate,cutter]
}]}})).ok);
await rebuild();
volume(40*30*10-12*16*10);
const cutFile=render.exportStep(part(),['result']);
const cutResult=await readBodyFile(new File([new Uint8Array(cutFile)],'result.stp'),render);
assert.ok((await app.execute({id:'feature.objects',payload:{objects:cutResult.bodies}})).ok);
await rebuild();
volume(10080);
// A radius, bevel and polygonal sphere must survive project reload and real
// exchange. Include a copied, rotated member using the same native prototype.
const rounded:Block={...plate,shape:{...plate.shape,radius:3,steps:2}};
const work:Block[]=[rounded,
  {...rounded,id:'second',shape:{...rounded.shape,x:-50,angle:90}},
  {...plate,id:'pin',shape:{...plate.shape,kind:'cylinder',sides:12,segments:2,bevel:2,x:75}},
  {...plate,id:'tip',shape:{...plate.shape,kind:'sphere',steps:5,x:135}}];
assert.ok((await app.execute({id:'feature.objects',payload:{objects:work}})).ok);
await rebuild();
const detailedVolume=app.getModelVolume()!;
const project=serializeCadDocument(part());
await app.replaceDocument(parseCadDocument(project));
await rebuild();
assert.deepEqual(items(),work);
volume(detailedVolume);
const details=render.getRenderModel(part())!.meshes;
const stepDetails=render.exportStep(part(),work.map(p=>p.id));
const stlDetails=await binaryStl(details,'mm').arrayBuffer();
for(const [name,bytes] of [['shapes.step',stepDetails],['shapes.stl',stlDetails]] as const){
  const imported=await readBodyFile(new File([new Uint8Array(bytes)],name),render);
  assert.ok((await app.execute({id:'feature.objects',payload:{objects:imported.bodies}})).ok);
  await rebuild();
  volume(detailedVolume,.05);
}
app.dispose();
console.log('PASS STL/OBJ/STEP · save/reopen, edit, volumes, three exports, bad inputs, 100 editable bodies');
