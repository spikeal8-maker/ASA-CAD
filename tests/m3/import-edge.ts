import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parseCadDocument} from '../../src';
import {importBodies,importEstimate,readBodyFile} from '../../src/application/BodyImport';
import {objectsOf,validateObjects} from '../../src/contracts/objects';
import {shells} from '../../src/contracts/importedBody';
import {routeChoices} from '../../src/web/pathModel';
import {modelPaths,patternOnPath} from '../../src/web/fusion/SelectionPath';
import {OpenCascadePartRenderAdapter} from '../../src/runtime/OpenCascadePartRenderAdapter';
import {box,fixture,near} from './reference-fixture';
import {plate,volume} from './perforated-mesh';
import type {CadSketchId,CadStableReferenceId} from '../../src/contracts/ids';

const {doc,run,build,core,app,save}=fixture();
const render=new OpenCascadePartRenderAdapter(core);
const mesh=(n?:number)=>new File([plate(n)],'Пластина.stl');
try{
  const medium=await readBodyFile(mesh(512));
  assert.deepEqual(medium.triangles,{before:16384,after:16384});
  const ring=await readBodyFile(new File([plate(768,true)],'Кольцо.stl'),undefined,0,false,12288,.05);
  const circular=ring.bodies[0].shape.source!;
  assert.ok(circular.format==='stl');
  assert.ok(ring.triangles?.before===24576&&ring.triangles.after<=16384);
  assert.ok(Math.abs(shells(circular)[0].volume-Math.PI*(400-36)*6)<1);
  assert.equal(circular.vertices.length-circular.indices.length/2,0);
  await assert.rejects(readBodyFile(mesh()),/упрощени/);
  const file=await readBodyFile(mesh(),undefined,0,false,4);
  assert.deepEqual(file.bounds,{minX:-20,minY:-20,minZ:0,maxX:20,maxY:20,maxZ:6});
  const body=file.bodies[0],source=body.shape.source!;
  assert.ok(source.format==='stl');
  assert.equal(file.triangles?.before,32768);assert.ok(file.triangles.after<=256,JSON.stringify(file.triangles));
  const {indices,vertices}=source;
  assert.equal(vertices.length-indices.length/2,0,'Euler characteristic of a through hole');
  near(shells(source)[0].volume,volume);
  const stepText=await readFile(new URL('../launcher/models/spacer.step',import.meta.url),'utf8');
  // Stress the exchange byte limit separately from the shape complexity.
  const data=stepText.replace('HEADER;','HEADER;'+('/*'+' '.repeat(1024)+'*/\n').repeat(2048));
  const spacer=await readBodyFile(new File([data],'spacer.step'),render);
  assert.ok(data.length>2*1048576);near(spacer.bodies[0].shape.width,30);
  const step=spacer.bodies[0],p=step.shape;
  const twice=[step,{...step,id:'step2'}];
  assert.throws(()=>importEstimate(doc(),' '.repeat(4*1048576),twice),/8 МиБ/);
  const seed=box(2,2,-50);seed.shape.length=2;seed.shape.y=60;
  const blank=save();
  await importBodies(app,doc(),JSON.stringify(doc()),[step,seed]);
  const rim=modelPaths(render.getRenderModel(doc())!.meshes.map(mesh=>({mesh,name:mesh.meshId})))
    .find(e=>e.meshId===step.id&&e.closed&&Math.abs(e.distance-30*Math.PI)<1);
  assert.ok(rim,'STEP outer edge');
  const bolt=patternOnPath([seed],rim,4,false,true,[step,seed]);
  assert.ok(bolt.pattern?.kind==='positions'&&bolt.pattern.guide?.kind==='import');
  const putStep=(width:number)=>run({id:'feature.objects',payload:{
    objects:[{...step,shape:{...p,width,length:width}},bolt],
  }});
  await putStep(30);
  const spacerVolume=Math.PI*(225-36)*p.height;
  await build(spacerVolume+32);
  const pitch=()=>{
    const a=objectsOf(doc())![1].children![2].shape!;
    return Math.hypot(a.x-seed.shape.x,a.y-seed.shape.y);
  };
  const was=pitch();near(was,30);near(rim.distance,Math.PI*30);
  await app.replaceDocument(parseCadDocument(save()));await putStep(42);await build();
  // An anisotropically scaled STEP goes through the kernel's general
  // B-spline transform. Check its volume to one part per million.
  near((core.getLastAnalysis()!.volume-32)/(spacerVolume*1.96)*100,100);
  near(pitch(),42);
  await app.replaceDocument(parseCadDocument(blank));
  await importBodies(app,doc(),JSON.stringify(doc()),[body,seed]);
  await build(volume+8);
  const {meshes}=render.getRenderModel(doc())!;
  const edges=modelPaths(meshes.map(mesh=>({mesh,name:mesh.meshId})));
  const edge=edges.find(e=>e.meshId===body.id&&Math.abs(e.distance-6)<.00001);
  assert.ok(edge,JSON.stringify(edges.map(e=>e.label).slice(0,20)));
  const array=patternOnPath([seed],edge,3,false,true,[body,seed]);
  assert.ok(array.pattern?.kind==='positions'&&array.pattern.guide?.kind==='import');
  const put=(height:number)=>run({id:'feature.objects',payload:{objects:[{...body,shape:{...body.shape,height}},array]}});
  await put(6);await build(volume+24);
  const before=save();await app.replaceDocument(parseCadDocument(before));await put(12);await build(2*volume+24);
  const restored=objectsOf(doc())![1];
  near(Math.abs(restored.children![2].z!-seed.z),12);
  assert.equal(restored.children![2].id,array.children[2].id);
  const replaced={...body,shape:{...body.shape,source:{...source,vertices:vertices.map((x,i)=>i%3?x:x*1.1)}}};
  assert.throws(()=>validateObjects([replaced,array]),/ребро изменилось/);
  assert.equal((await app.execute({id:'feature.objects',payload:{objects:[replaced,array]}})).ok,false);
  await build(2*volume+24);
  const id=await run({id:'feature.construction',payload:{op:'create',tool:'frame',
    values:['0 0 0','1 0 0','0 1 0'],name:'Опора'}}) as CadStableReferenceId;
  const sketchId=await run({id:'feature.construction',payload:{op:'sketch',id}}) as CadSketchId;
  await run({id:'sketch.rectangle',payload:{sketchId,origin:[0,0],width:25,height:8}});
  await run({id:'sketch.finish',payload:{sketchId}});
  const paths=routeChoices(doc()).filter(p=>p.piece.sketchId===sketchId);
  assert.equal(paths.length,4);
  const guide=paths.find(p=>p.distance===25)!;
  const next=patternOnPath([seed],{...guide,segment:-1,meshId:''},3,false,true,[body,seed],doc());
  await run({id:'feature.objects',payload:{objects:[body,next]}});
  const item={...doc().constructions![0],values:['0 0 0','0 1 0','0 0 1']};
  await run({id:'feature.construction',payload:{op:'edit',item}});
  const rotated=objectsOf(doc())![1].children![2].shape!;
  near(rotated.x,seed.shape.x);near(Math.abs(rotated.y-seed.shape.y),25);
  await app.replaceDocument(parseCadDocument(save()));await build(volume+24);
  console.log('PASS dense STL',file.triangles,'ring',ring.triangles,'STEP',data.length,
    'linked rim 30→42, source revision, construction plane, reload');
}finally{app.dispose();}
