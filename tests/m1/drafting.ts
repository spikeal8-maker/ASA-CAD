import { partSheet } from '../../src/application/PartSheet';
import { projectDrawing } from '../../src/application/drawingViews';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CadApplicationImpl, createEmptyCadDocument, linkDimension, migrateCadDocument, serializeCadDocument,
  type CadDraftId, type CadDrawingDocument, type CadRuntimeAdapter, type DraftGeometry } from '../../src';

const runtime:CadRuntimeAdapter={
  async recompute(){return {ok:true, diagnostics:[],runtimeRevision:'2d'};},
  async captureReference(){ throw Error('A drawing must not call the part kernel'); }, dispose(){},
};
const input={...createEmptyCadDocument('drawing'),schemaVersion:3,sheets:[]};
const initial=migrateCadDocument(input) as CadDrawingDocument;
assert.deepEqual(input.sheets,[]);
assert.deepEqual(initial,migrateCadDocument(input));
assert.equal(initial.sheets[0].format,'A4');
assert.equal(initial.sheets[0].stamp.name,input.title);
const app=new CadApplicationImpl(initial,runtime);
const sheetId=initial.sheets[0].id;
const sheet=()=>(app.getDocument() as CadDrawingDocument).sheets[0];
const snapshot=()=>serializeCadDocument(app.getDocument());
const create=(geometry:DraftGeometry)=>app.execute({id:'draft.create',payload:{sheetId,geometry}});
assert.equal(app.getCommandAvailability('sketch.line').enabled,false);
assert.equal((await create({type:'line',points:[[0,0],[0,0]],style:'main'})).ok,false);
assert.equal(app.getState().canUndo,false);
const line:DraftGeometry={type:'line',style:'main',points:[[0,0],[50,0]]};
const result=await create(line);
const entityId=result.createdIds![0] as CadDraftId;
const dimension=linkDimension({type:'linear',style:'thin',points:[[0,0],[50,0],[30,12]]},sheet().entities);
assert.equal(dimension.links?.[1]?.role,'end');
await create(dimension);
const before=snapshot();
assert.equal((await app.execute({id:'draft.update',payload:{entityId,sheetId,geometry:{...line,points:[[0,0],[70,0]]}}})).ok,true);
assert.deepEqual(sheet().entities[1].points[1],[70,0]);
const after=snapshot();
assert.notEqual(before,after);
await app.undo();
assert.equal(snapshot(),before);
await app.redo();
assert.equal(snapshot(),after);
assert.equal((await app.execute({id:'draft.update',payload:{entityId,sheetId,geometry:{...line,points:[[0,0],[NaN,0]]}}})).ok,false);
assert.equal(snapshot(),after);
await app.execute({id:'draft.delete',payload:{entityId,sheetId}});
assert.deepEqual(sheet().entities,[]);
await app.undo();
assert.equal(snapshot(),after);
const arc=await create({type:'arc',points:[[80,100],[110,100],[80,165]],style:'thin'});
assert.deepEqual(sheet().entities[2].points[2],[80,130]);
assert.equal((await create({type:'radius',style:'thin',points:[[120,160]],source:arc.createdIds![0] as CadDraftId})).ok,true);
assert.equal((await create({type:'angular',style:'thin',points:[[80,100],[80,130],[110,100],[100,120]]})).ok,true);
assert.equal((await create({type:'polygon',style:'main',sides:2,points:[[5,5],[6,6]]})).ok,false);
assert.equal((await create({type:'diameter',style:'thin',points:[[120,160]],source:entityId})).ok,false);
const second=await app.execute({id:'drawing.sheet',payload:{op:'add'}});
assert.equal(second.ok,true);
assert.equal((await app.execute({id:'drawing.sheet',payload:{op:'remove',sheetId}})).ok,true);
assert.equal(sheet().entities.length,0);
assert.equal((await create(line)).ok,false,'unknown sheet must not fall through to current sheet');
await app.undo();
assert.equal(sheet().entities.length,5);
const reopened=migrateCadDocument(snapshot());
assert.deepEqual(reopened,app.getDocument());
await app.replaceDocument(reopened);
assert.equal(sheet().entities[0].id,entityId);
assert.equal(app.getState().canUndo,false);
const duplicate=JSON.parse(snapshot());
duplicate.sheets[1].entities=duplicate.sheets[0].entities;
assert.throws(()=>migrateCadDocument(duplicate),/Неоднозначный/);
const missing=JSON.parse(snapshot());
missing.sheets[0].entities.shift();
assert.throws(()=>migrateCadDocument(missing),/привязки/);
await app.replaceDocument(createEmptyCadDocument('fragment'));
assert.equal(app.getCommandAvailability('drawing.sheet').enabled,false);
assert.equal((await app.execute({id:'draft.create',payload:{geometry:line}})).ok,true);
assert.deepEqual(migrateCadDocument(snapshot()),app.getDocument());
await app.replaceDocument(createEmptyCadDocument('part'));
assert.equal(app.getCommandAvailability('draft.create').enabled,false);
assert.equal((await create(line)).ok,false);
const fixture=readFileSync('tests/fixtures/schema/v4-drawing.json','utf8');
assert.deepEqual(migrateCadDocument(fixture),JSON.parse(fixture));
// A symmetric box cannot reveal a mirrored left profile. Use a triangular prism.
const prism={
  bounds:{minX:0,minY:0,minZ:0,maxX:60,maxY:40,maxZ:10},runtimeRevision:'prism',
  meshes:[{meshId:'wedge',positions:new Float32Array([0,0,0,0,40,0,0,0,10,60,0,0,60,40,0,60,0,10]),
    indices:new Uint32Array([0,2,1,3,4,5,0,1,4,0,4,3,1,2,5,1,5,4,2,0,3,2,3,5]),
    normals:new Float32Array(),faceGroups:[0,3,6,12,18].map((start,i)=>({start,count:i<2?3:6,faceIndex:i}))}],
};
for(const [units,factor] of [['mm',1],['cm',10],['inch',25.4],['m',1000]] as const){
  const single=partSheet(prism,units,'Профиль','front','A4');
  assert.equal(single.doc.units,'mm');
  const span=(points:readonly (readonly number[])[],axis:number)=>{
    const coordinates=points.map(point=>point[axis]);
    return Math.max(...coordinates)-Math.min(...coordinates);
  };
  const outline=single.doc.sheets[0].entities.flatMap(e=>e.points);
  assert.ok(Math.abs(span(outline,0)-60*factor)<1e-6);
  assert.ok(Math.abs(span(outline,1)-10*factor)<1e-6);
  for(const paper of ['A4','A3','portrait'] as const) {
    const {doc,width,height,scale}=partSheet(prism,units,'Три вида','standard',paper);
    const points=doc.sheets[0].entities.flatMap(e=>e.points);
    assert.ok(points.every(([x,y])=>x*scale>=20&&x*scale<=width-5&&y*scale>=60&&y*scale<=height-5));
    assert.ok(Math.abs((span(points,0)-100*factor)*scale-15)<1e-6);
    assert.ok(Math.abs((span(points,1)-50*factor)*scale-15)<1e-6);
  }
  const slice=projectDrawing(prism,'section',[0,0],5*factor,0,units).flatMap(e=>e.points);
  assert.ok(Math.abs(span(slice,0)-60*factor)<1e-6);
}
const shape=projectDrawing(prism,'left',[0,0],5,15).flatMap(e=>e.points);
assert.ok(shape.some(([x,y])=>x===20&&y===5),'High edge must be at the right of the left view');
assert.ok(!shape.some(([x,y])=>x===-20&&y===5),'Left view must not mirror an asymmetric outline');
const standard=projectDrawing(prism,'standard',[0,0],5,15).flatMap(e=>e.points);
assert.ok(standard.some(([x,y])=>x===85&&y===5));
assert.ok(!standard.some(([x,y])=>x===45&&y===5));
console.log('Drafting PASS: v3 migration, dimensions, validation, history, sheets, fragment, reload');
