import assert from 'node:assert/strict';
import { applyDocumentEditCommandTo } from '../../src/application/CadDocumentEditApply';
import { projectDrawing } from '../../src/application/drawingViews';
import { replaceProjection } from '../../src/application/ProjectionMatch';
import { bindModelViews, modelLink } from '../../src/application/ModelProjection';
import { partSheet, viewPositions } from '../../src/application/PartSheet';
import { modelSectionLayout } from '../../src/application/RefreshSections';
import { sheetSection } from '../../src/application/SheetSection';
import { parseCadDocument, serializeCadDocument, type CadDrawingDocument } from '../../src/contracts/document';
import { distance, linkDimension, type DraftEntity } from '../../src/contracts/drafting';
import { createCadId, type CadDraftId } from '../../src/contracts/ids';
import type { ModelSource } from '../../src/contracts/partProjection';
import type { CadRenderModel } from '../../src/contracts/render';
import { bindSection, checkedSection } from '../../src/contracts/sheetSection';
import { house, scene } from './houseFixture';

const id=()=>createCadId<CadDraftId>('draft');
// A removed window and its differently positioned replacement can have
// exactly the same number of vertices. Their dimensions are not equivalent.
const wall:DraftEntity={id:id(),type:'line',points:[[2,1],[7,1]],style:'main'};
const size=linkDimension({type:'linear',style:'thin',points:[[2,1],[7,1],[5,4]]},[wall]);
const boxes=[{center:[5,5] as const,size:[10,10] as const}];
assert.throws(()=>replaceProjection([wall,{...size,id:id()}],[wall],boxes,
  [{type:'line',style:'main',points:[[3,1],[8,1]]}],boxes),/привязка размера/);
const {core,part,frame}=await scene();
const source:ModelSource={kind:'part',host:'lab',projectId:'home',documentId:part.documentId,
  title:part.title,units:part.units,revision:1};
function reopen(doc:CadDrawingDocument){
  const saved=serializeCadDocument(doc);
  assert.ok(!saved.includes('"meshes"'));
  // Like JSONB, keep arrays in order but do not rely on object key order.
  const file=parseCadDocument(JSON.parse(saved,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)
    ?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a<b?1:a>b?-1:0)):v));
  assert.equal(file.kind,'drawing');
  return file;
}
function refresh(doc:CadDrawingDocument,model:CadRenderModel,revision:number){
  return applyDocumentEditCommandTo(doc,{id:'drawing.sheet',payload:{op:'modelViews',owner:'drawing',
    sheetId:doc.sheets[0].id,source:{...source,revision},layout:'standard',model}});
}
function replay(doc:CadDrawingDocument,index:number,page=0){
  return applyDocumentEditCommandTo(doc,{id:'draft.batch',payload:{sheetId:doc.sheets[page].id,
    add:[],remove:[],param:{op:'replay',index}}});
}
function rejectEdits(doc:CadDrawingDocument,model:CadRenderModel,revision:number,error:RegExp){
  const edited=structuredClone(doc);
  const line=edited.sheets[0].entities[0];
  const [x,y]=line.points[0];
  line.points[0]=[x+0.1,y];
  const before=serializeCadDocument(edited);
  assert.throws(()=>refresh(edited,model,revision),error);
  assert.equal(serializeCadDocument(edited),before);
}

try{
  const initial=await frame(house());
  const taller=await frame(house(26.5));
  for(const legacy of [true,false])for(const scale of [1,.5]){
    const {doc,width,height}=partSheet(initial,'mm',part.title,'standard','A4');
    const page=doc.sheets[0];
    page.scale=scale;
    const {front}=viewPositions(initial,'mm','standard',width,height,scale);
    if(legacy||scale!==1)
      page.entities=projectDrawing(initial,'standard',front,0,15/scale,'mm',legacy).map(g=>({...g,id:id()}));
    if(legacy){
      assert.equal(page.entities.length,42);
      assert.equal(modelLink(doc),undefined);
    }else bindModelViews(doc,source,'standard',initial);
    // Both endpoints are picked on the front projection. The old roof is a
    // polyline without named anchors. The new view also offers a wall anchor.
    const [x,y]=front;
    const dimension=linkDimension({type:'linear',style:'thin',direction:'aligned',measure:{decimals:1},
      points:[[x,y+20.75],[x+10,y-.75],[x+22,y+12]]},page.entities);
    assert.equal(!!dimension.links?.[1],!legacy);
    page.stamp.author='Иванов';
    const sheetId=page.id;
    const cmd=applyDocumentEditCommandTo(doc,{id:'draft.create',payload:{sheetId,geometry:dimension}});
    const dimId=cmd.createdIds![0];
    assert.equal(doc.sheets[0].entities[legacy?42:34].id,dimId);
    applyDocumentEditCommandTo(doc,{id:'draft.batch',payload:{sheetId,remove:[],add:[
      {type:'text',text:'Домик. Фасад',style:'thin',points:[[40,120]]},
      {type:'line',style:'main',points:[[40,118],[90,118]]}
    ]}});
    const manual=doc.sheets[0].entities.slice(-2);

    function check(file:CadDrawingDocument,revision:number){
      const sheet=file.sheets[0],link=modelLink(file);
      assert.equal(link?.revision,revision);
      assert.equal(link?.ids.length,34);
      assert.equal(sheet.entities.length,34+1+manual.length);
      assert.equal(sheet.entities.filter(e=>e.style==='dashed').length,16);
      assert.equal(sheet.stamp.author,page.stamp.author);
      assert.deepEqual(sheet.entities.filter(e=>manual.some(row=>row.id===e.id)),manual);
      assert.deepEqual(file.linkedDocuments,[{projectId:source.projectId,documentId:part.documentId,kind:'part',revision}]);
      const dim=sheet.entities.find(e=>e.id===dimId)!;
      const [apex,corner,label]=dim.points;
      const shift=revision===1?0:2.5;
      assert.deepEqual(apex,[x,y+20.75+shift]);
      assert.deepEqual(corner,[x+10,y-.75-shift]);
      assert.deepEqual(label,[x+22,y+12]);
      assert.equal(dim.measure?.decimals,1);
      assert.equal(distance(apex,corner).toFixed(1),revision===1?'23.7':'28.3');
      if(!legacy)assert.ok(dim.links?.[1]&&link?.ids.includes(dim.links[1].id));
    }

    const open=reopen(doc);
    if(legacy){
      rejectEdits(open,initial,1,/не совпадают/);
      assert.ok(refresh(open,initial,1).ok);
    }
    const linked=reopen(open);
    check(linked,1);
    rejectEdits(linked,taller,2,/изменены вручную/);
    assert.ok(refresh(linked,taller,2).ok);
    const updated=reopen(linked);
    check(updated,2);
    assert.throws(()=>refresh(updated,initial,1),/Источник изменился/);
    check(updated,2);
    // History must restore the exact pre-link order (42 rather than 34 model
    // entities), so earlier user operations can be replayed after reload.
    const tip=updated.sheets[0].track!.cursor;
    replay(updated,0);
    assert.deepEqual(updated.sheets[0].entities,page.entities);
    assert.equal(modelLink(updated)?.revision,legacy?undefined:1);
    assert.deepEqual(updated.linkedDocuments,doc.linkedDocuments);
    replay(updated,1);
    assert.equal(updated.sheets[0].entities[legacy?42:34].id,dimId);
    const restored=reopen(updated);
    replay(restored,tip-1);
    check(restored,1);
    const saved=serializeCadDocument(restored);
    assert.throws(()=>refresh(restored,taller,2),/последнему шагу/);
    assert.equal(serializeCadDocument(restored),saved);
    replay(restored,tip);
    check(restored,2);
    assert.equal(tip,legacy?4:3);
  }
  // A single rebuild moves the section arrows on the projection sheet and
  // replaces the independent cut on a second sheet. Both get new IDs.
  const {doc,width,height,scale}=partSheet(initial,'mm',part.title,'standard','A4');
  bindModelViews(doc,source,'standard',initial);
  for(let i=0;i<2;i++)applyDocumentEditCommandTo(doc,{id:'drawing.sheet',payload:{op:'add'}});
  const paper={width,height,scale};
  for(const i of [0,1]){
    const sheet=doc.sheets[i];
    const layout=modelSectionLayout(initial,i?undefined:'standard',paper,'А',sheet.entities);
    const add=bindSection(sheetSection(initial,layout,paper,sheet.entities),'cut',{
      owner:'drawing',part:{id:source.projectId,documentId:source.documentId,revision:1},layout,scale
    });
    applyDocumentEditCommandTo(doc,{id:'draft.batch',payload:{sheetId:sheet.id,add,remove:[]}});
  }
  const original=reopen(doc).sheets.map(s=>s.entities);
  refresh(doc,taller,2);
  const next=reopen(doc).sheets.map(s=>s.entities);
  for(const i of [0,1]){
    const a=checkedSection(original[i],'cut'),b=checkedSection(next[i],'cut');
    assert.notEqual(a.group[0].id,b.group[0].id);
    assert.equal(b.binding.part.revision,2);
  }
  assert.equal(doc.sheets[2].track,undefined);
  refresh(doc,taller,2); // same revision and geometry must not append another step
  assert.deepEqual(doc.sheets.map(s=>s.track?.cursor),[2,2,undefined]);
  const restored=reopen(doc);
  refresh(restored,taller,2);
  assert.deepEqual(restored.sheets.map(s=>s.track?.cursor),[2,2,undefined]);
  replay(restored,1,1);
  assert.equal(modelLink(restored)?.revision,1);
  assert.deepEqual(restored.sheets.map(s=>s.entities),original);
  for(const i of [0,1]){
    replay(restored,0,i);
    assert.ok(restored.sheets[i].entities.every(e=>!e.sectionKey));
    replay(restored,1,i);
    assert.deepEqual(restored.sheets[i].entities,original[i]);
  }
  replay(restored,2);
  assert.equal(modelLink(restored)?.revision,2);
  assert.deepEqual(restored.sheets.map(s=>s.entities),next);
  applyDocumentEditCommandTo(restored,{id:'draft.create',payload:{sheetId:restored.sheets[1].id,
    geometry:{type:'text',style:'thin',points:[[50,145]],text:'Примечание на втором листе'}}});
  const saved=serializeCadDocument(restored);
  assert.throws(()=>replay(restored,1),/Лист 2/);
  assert.equal(serializeCadDocument(restored),saved);
  replay(restored,2,1);
  replay(restored,1);
  assert.deepEqual(restored.sheets.map(s=>s.entities),original);
  console.log('PASS linked house, 42 old entities, 23.7 to 28.3 mm roof and history replay across sections on two sheets');
}finally{core.dispose();}
