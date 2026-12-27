import assert from 'node:assert/strict';
import initOpenCascade from '../../vendor/toubkal/node_modules/opencascade.js/dist/node.js';
import { objectsFeature } from '../../src/application/commands/ObjectsFeature';
import { applyModelViews, bindModelViews, modelLink } from '../../src/application/ModelProjection';
import { partSheet, viewPositions } from '../../src/application/PartSheet';
import { modelSectionLayout, refreshSections } from '../../src/application/RefreshSections';
import { sectionModelMm, sheetSection } from '../../src/application/SheetSection';
import { createEmptyCadDocument, parseCadDocument, serializeCadDocument } from '../../src/contracts/document';
import type { DraftEntity } from '../../src/contracts/drafting';
import { createCadId, type CadDraftId } from '../../src/contracts/ids';
import type { Block, Item } from '../../src/contracts/objects';
import { bindSection, checkedSection, type SectionLayout } from '../../src/contracts/sheetSection';
import { OpenCascadePartRuntime } from '../../src/runtime/OpenCascadePartRuntime';
import { OpenCascadePartRenderAdapter } from '../../src/runtime/OpenCascadePartRenderAdapter';
import { box } from '../m1/houseFixture';

const core=new OpenCascadePartRuntime(await initOpenCascade());
const render=new OpenCascadePartRenderAdapter(core);
const part=createEmptyCadDocument('part',{title:'Домик'});
const owner='drawing',ref={id:'model',documentId:part.documentId,revision:1};
const id=()=>createCadId<CadDraftId>('draft');

async function house(size:number){
  if(part.kind!=='part')throw Error('part');
  const color='#ca1f28';
  const block=(name:string,x:number,y:number,z:number,width:number,length:number,height:number,
    cut=false,kind:'box'|'pyramid'='box'):Block=>({id:name,name,z,color,shape:{kind,x,y,width,length,height,cut,wall:1,angle:0}});
  const objects:Item[]=[{id:'home',name:'Домик',color,mode:'union',children:[
    block('wall',0,0,0,size,size,20),block('void',0,0,-1,size-2,size-2,22,true),
    block('door',3.6,-size/2,-1,7,5,16,true),block('window',-5,-size/2,6,5,5,9,true),
  ]},block('roof',0,0,20,size,size,21.5,false,'pyramid')];
  assert.ok(objectsFeature(part,{id:'feature.objects',payload:{objects}}).ok);
  const result=await core.recompute(part);
  assert.ok(result.ok,result.diagnostics[0]?.message);
  return render.getRenderModel(part)!;
}

function area(lines:DraftEntity[]){
  let total=0;
  for(const g of lines)if(g.type==='polyline'&&!g.solid){
    let sum=0;
    for(let i=1;i<g.points.length;i++){
      const [x,y]=g.points[i-1],[u,v]=g.points[i];
      sum+=x*v-u*y;
    }
    total+=Math.abs(sum)/2;
  }
  return Math.round(total*1000)/1000;
}

async function checkSectionUnits(){
  for(const [units,mm] of [['cm',10],['m',1000],['inch',25.4],['mm',1]] as const){
    const cube=createEmptyCadDocument('part',{units,title:'Cube'});
    assert.equal(cube.kind,'part');
    const frame=async(width:number)=>{
      const objects=[box('cube',0,40/mm,0,width/mm,20/mm,20/mm)];
      assert.ok(objectsFeature(cube,{id:'feature.objects',payload:{objects}}).ok);
      assert.ok((await core.recompute(cube)).ok);
      return render.getRenderModel(cube)!;
    };
    const model=await frame(20),original=structuredClone(model);
    const {doc,width,height,scale}=partSheet(model,units,cube.title,'standard','A4');
    const paper={width,height,scale,stamp:60},sheet=doc.sheets[0];
    const partRef={...ref,documentId:cube.documentId};
    const source={kind:'part' as const,host:'local' as const,units,title:cube.title,
      projectId:ref.id,revision:1,documentId:cube.documentId};
    bindModelViews(doc,source,'standard',model);
    const sectionModel=sectionModelMm(model,units);
    const plan=modelSectionLayout(sectionModel,'standard',paper,'А',sheet.entities);
    assert.ok(Math.abs(plan.offset-40)<.001,units+' plane should be 40 mm, got '+plan.offset);
    assert.deepEqual(plan.anchor,viewPositions(model,units,'standard',width,height,scale).top);
    const items=sheetSection(sectionModel,plan,paper,sheet.entities);
    const group=bindSection(items,'cube',{layout:plan,owner,scale,part:partRef}).map(g=>({...g,id:id()}));
    assert.equal(area(group),400,units+' initial section');
    assert.deepEqual(model,original);
    sheet.entities.push(...group);
    const saved=parseCadDocument(serializeCadDocument(doc));
    assert.equal(saved.kind,'drawing');
    const next=await frame(30);
    applyModelViews(saved,{op:'modelViews',owner,sheetId:sheet.id,layout:'standard',model:next,
      source:{...source,revision:2}});
    const updated=checkedSection(saved.sheets[0].entities,'cube');
    assert.equal(area(updated.group),600,units+' after reopening and resizing');
    assert.deepEqual(updated.binding.layout.anchor,viewPositions(next,units,'standard',width,height,scale).top);
    assert.equal(modelLink(saved)?.units,units);
  }
  console.log('PASS mm, cm, m and inch section, offset, reference arrows and saved rebuild');
}

try{
  await checkSectionUnits();
  const model=await house(20);
  const {doc,width,height,scale}=partSheet(model,'mm',part.title,'standard','A4');
  const paper={width,height,scale,stamp:60};
  const page=doc.sheets[0];
  const source={kind:'part' as const,host:'lab' as const,units:'mm' as const,title:part.title,
    projectId:ref.id,revision:ref.revision,documentId:ref.documentId};
  bindModelViews(doc,source,'standard',model);
  const plan=modelSectionLayout(model,'standard',paper,'А',page.entities);
  const positions=viewPositions(model,'mm','standard',width,height,scale);
  assert.equal(plan.axis,1);
  assert.deepEqual(plan.anchor,positions.top);
  assert.ok(plan.origin[0]>positions.left[0]+20);
  function add(key:string,layout:SectionLayout){
    const items=sheetSection(model,layout,paper,page.entities);
    const group=bindSection(items,key,{layout,owner,scale,part:ref}).map(g=>({...g,id:id()}));
    page.entities.push(...group);
    return group;
  }
  const vertical=add('cut',plan);
  assert.equal(area(vertical),255); // two 1×20 walls and a triangular roof
  const other=modelSectionLayout(model,'standard',paper,'Б',page.entities);
  assert.notDeepEqual(other.origin,plan.origin);
  const horizontal=add('plan',{...other,anchor:positions.front,axis:2,offset:10,angle:0,pitch:1});
  assert.equal(area(horizontal),64); // cross both openings and the cavity
  const middle=horizontal.filter(g=>g.style==='thin'&&Math.abs(g.points[0][1]-other.origin[1])<9);
  assert.ok(middle.length>=30);
  assert.ok(middle.every(g=>Math.abs(g.points[1][0]-g.points[0][0])<1.001));
  assert.ok(Math.abs(horizontal[0].points[0][1]-(positions.front[1]+10-20.75))<1e-4);
  const manual:DraftEntity={id:id(),type:'line',style:'thin',points:[[39,62],[68,80]]};
  page.entities.push(manual);
  const saved=serializeCadDocument(doc),reopened=parseCadDocument(saved);
  assert.equal(reopened.kind,'drawing');
  const sheet=reopened.sheets[0];
  const next=await house(24),revision={...ref,revision:2};
  refreshSections(sheet,next,revision,'other','standard');
  refreshSections(sheet,next,{...revision,id:'other'},owner,'standard');
  assert.equal(serializeCadDocument(reopened),saved);
  assert.throws(()=>refreshSections(sheet,next,{...revision,documentId:'other'},owner,'standard'),/заменена/);
  assert.throws(()=>refreshSections(sheet,next,{...revision,revision:0},owner,'standard'),/устарела/);
  const edited=structuredClone(sheet);
  edited.entities.find(e=>e.sectionKey==='plan')!.points[0]=[0,0];
  const before=structuredClone(edited);
  assert.throws(()=>refreshSections(edited,next,revision,owner,'standard'),/целиком/);
  assert.deepEqual(edited,before);
  const linked=structuredClone(sheet);
  linked.entities.push({...manual,id:id(),links:[{id:vertical[0].id,role:'start'},null]});
  assert.throws(()=>refreshSections(linked,next,revision,owner,'standard'),/размер/);
  refreshSections(sheet,next,revision,owner,'standard');
  const a=checkedSection(sheet.entities,'cut'),b=checkedSection(sheet.entities,'plan');
  assert.equal(area(a.group),298);
  assert.equal(area(b.group),80);
  const moved=viewPositions(next,'mm','standard',width,height,scale);
  assert.deepEqual(a.binding.layout.anchor,moved.top);
  assert.deepEqual(b.binding.layout.anchor,moved.front);
  assert.deepEqual(a.binding.part,revision);
  assert.deepEqual(b.binding.part,revision);
  assert.deepEqual(sheet.entities.at(-1),manual);
  const after=serializeCadDocument(reopened);
  refreshSections(sheet,next,revision,owner,'standard');
  assert.equal(serializeCadDocument(reopened),after);
  const copy=structuredClone(doc);
  applyModelViews(copy,{op:'modelViews',owner:'new-copy',sheetId:page.id,layout:'standard',model:next,
    source:{...source,revision:2}});
  const cut=checkedSection(copy.sheets[0].entities,'cut');
  assert.equal(area(cut.group),298);
  assert.equal(cut.binding.owner,'new-copy');
  assert.equal(cut.binding.part.revision,2);
  applyModelViews(doc,{op:'modelViews',owner,sheetId:page.id,layout:'standard',model:next,
    source:{...source,revision:2}});
  const latest=parseCadDocument(serializeCadDocument(doc));
  assert.equal(latest.kind,'drawing');
  assert.equal(modelLink(latest)?.revision,2);
  assert.equal(area(checkedSection(latest.sheets[0].entities,'cut').group),298);
  assert.equal(area(checkedSection(latest.sheets[0].entities,'plan').group),80);
  console.log('PASS linked wall, roof, door, window, hatching, arrows, reload, revision, owner and atomicity');
}finally{core.dispose();}
