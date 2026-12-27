import type { CadDocument, CadDrawingDocument, CadDrawingSheet } from '../contracts/document';
import { sheetFormats } from '../contracts/drafting';
import type { CadSheetId } from '../contracts/ids';
import type { ModelSource, Projection, ProjectionEdit, ViewBox, ViewLayout } from '../contracts/partProjection';
import type { CadRenderModel } from '../contracts/render';
import { sectionSignature } from '../contracts/sheetSection';
import { mmPerUnit, projectDrawing } from './drawingViews';
import { viewPositions } from './PartSheet';
import { findProjection, replaceProjection } from './ProjectionMatch';
import { refreshSections } from './RefreshSections';
import { sectionModelMm } from './SheetSection';

const tag='asa-screen-views-v1';
function valid(source:ModelSource,layout:ViewLayout){
  return source?.kind==='part'&&['lab','local'].includes(source.host)&&
    typeof source.projectId==='string'&&/^[\w-]{1,128}$/.test(source.projectId)&&
    typeof source.documentId==='string'&&!!source.documentId&&typeof source.title==='string'&&
    Object.hasOwn(mmPerUnit,source.units)&&Number.isSafeInteger(source.revision)&&
    source.revision>=(source.host==='lab'?1:0)&&['standard','top','left','front','iso'].includes(layout);
}
export function modelLink(doc:CadDocument):Projection|undefined{
  if(doc.kind!=='drawing'||!Array.isArray(doc.modelReferences))return;
  const matches=doc.modelReferences.filter(v=>(v as Projection)?.binding===tag) as Projection[];
  const p=matches[0];
  if(matches.length!==1||!valid(p,p.layout)||!doc.sheets.some(s=>s.id===p.sheetId)||
    typeof p.signature!=='string'||!Array.isArray(p.ids)||p.ids.length<1||p.ids.length>500||
    !p.ids.every(id=>typeof id==='string')||new Set(p.ids).size!==p.ids.length||
    !Array.isArray(p.frames)||p.frames.length!==(p.layout==='standard'?3:1)||
    !p.frames.every(f=>[f?.center,f?.size].every(a=>Array.isArray(a)&&a.length===2&&a.every(Number.isFinite))))return;
  return p;
}

function viewPlan(sheet:CadDrawingSheet,model:CadRenderModel,source:ModelSource,layout:ViewLayout){
  const [a,b]=sheetFormats[sheet.format],scale=sheet.scale;
  const [w,h]=sheet.orientation==='portrait'?[a,b]:[b,a];
  const {minX,maxX,minY,maxY,minZ,maxZ}=model.bounds;
  const mm=mmPerUnit[source.units],x=(maxX-minX)*mm,y=(maxY-minY)*mm,z=(maxZ-minZ)*mm;
  const {front,top,left}=viewPositions(model,source.units,layout,w,h,scale);
  const views:Record<Exclude<ViewLayout,'standard'>,ViewBox>={
    front:{center:front,size:[x,z]},top:{center:top,size:[x,y]},left:{center:left,size:[y,z]},
    iso:{center:front,size:[(x+y)*Math.sqrt(.75),z+(x+y)*.5]},
  };
  const frames=layout==='standard'?[views.front,views.top,views.left]:[views[layout]];
  if(frames.some(({center:[u,v],size:[dx,dy]})=>(u-dx/2)*scale<20-1e-5||(u+dx/2)*scale>w-5+1e-5||
    (v-dy/2)*scale<(sheet.stamp.form==='2a'?20:60)-1e-5||(v+dy/2)*scale>h-5+1e-5))
    throw Error('Виды выходят за рамку. Уменьшите масштаб листа и обновите виды.');
  return {frames,geometry:(legacy=false)=>projectDrawing(model,layout,front,0,15/scale,source.units,legacy)};
}
export function removeModelViews(doc:CadDrawingDocument,id:CadSheetId){
  const p=modelLink(doc);
  if(!p||p.sheetId!==id)return;
  doc.modelReferences=doc.modelReferences.filter(r=>r!==p);
  doc.linkedDocuments=doc.linkedDocuments.filter(r=>r.documentId!==p.documentId||r.projectId!==p.projectId||r.kind!=='part');
}
function record(doc:CadDrawingDocument,sheet:CadDrawingSheet,source:ModelSource,layout:ViewLayout,
  frames:ViewBox[],items:CadDrawingSheet['entities']){
  const {kind,documentId,projectId,revision,title,host,units}=source;
  const ref={kind,documentId,projectId,revision};
  const link:Projection={...ref,title,host,units,binding:tag,sheetId:sheet.id,layout,frames,
    ids:items.map(e=>e.id),signature:sectionSignature(items)};
  doc.modelReferences.push(link);
  doc.linkedDocuments.push(ref);
  if(!modelLink(doc))throw Error('Не удалось подтвердить связь видов с деталью.');
}

/** Called only on a fresh copy produced by partSheet, before any manual edits. */
export function bindModelViews(doc:CadDrawingDocument,source:ModelSource,layout:ViewLayout,model:CadRenderModel){
  const sheet=doc.sheets[0];
  record(doc,sheet,source,layout,viewPlan(sheet,model,source,layout).frames,sheet.entities);
}

/** Invoked on the command's candidate document, before validation and commit. */
export function applyModelViews(doc:CadDrawingDocument,edit:ProjectionEdit){
  const {model,source,layout,owner,sheetId}=edit;
  const sheet=doc.sheets.find(v=>v.id===sheetId),p=modelLink(doc);
  if(doc.sheets.some(s=>s.track&&s.track.cursor<s.track.steps.length))
    throw Error('Вернитесь к последнему шагу истории перед обновлением видов.');
  if(!sheet||!valid(source,layout)||owner===source.projectId||p&&(p.sheetId!==sheetId||p.host!==source.host||
    p.projectId!==source.projectId||p.documentId!==source.documentId||p.revision>source.revision||p.layout!==layout))
    throw Error('Источник изменился. Проверьте проект и редакцию детали.');
  const {frames,geometry}=viewPlan(sheet,model,source,layout);
  const lines=geometry(),byId=new Map(sheet.entities.map(e=>[e.id,e]));
  const prior=p?p.ids.map(id=>byId.get(id)!):!sheet.entities.length?[]:
    findProjection(sheet.entities,lines)??findProjection(sheet.entities,geometry(true));
  if(!prior)throw Error('Виды на листе не совпадают с моделью. Проверьте деталь, набор видов и масштаб. Лист сохранён без изменений.');
  if(p&&(prior.some(e=>!e||e.sectionKey)||sectionSignature(prior)!==p.signature))
    throw Error('Линии вида изменены вручную. Отмените правки этих линий перед перестроением. Лист не изменён.');
  const {fresh,rest}=replaceProjection(sheet.entities,prior,p?.frames??frames,lines,frames);
  sheet.entities=[...fresh,...rest];
  let sectionModel:CadRenderModel|undefined;
  for(const s of doc.sheets){
    if(!s.entities.some(e=>e.sectionView?.part.id===source.projectId))continue;
    sectionModel??=sectionModelMm(model,source.units);
    refreshSections(s,sectionModel,{id:source.projectId,documentId:source.documentId,
      revision:source.revision},owner,s===sheet?layout:undefined,!!p);
  }
  removeModelViews(doc,sheet.id);
  record(doc,sheet,source,layout,frames,fresh);
}
