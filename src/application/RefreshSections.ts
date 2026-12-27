import type { CadDrawingSheet } from '../contracts/document';
import { sheetFormats, type DraftEntity, type Point } from '../contracts/drafting';
import { createCadId, type CadDraftId } from '../contracts/ids';
import type { CadRenderModel } from '../contracts/render';
import { bindSection, checkedSection, type SectionBinding, type SectionLayout } from '../contracts/sheetSection';
import { viewPositions, type Layout } from './PartSheet';
import { sheetSection, type Paper } from './SheetSection';

export function projectionAnchor(model:CadRenderModel,views:Layout|undefined,paper:Paper,axis:number) {
  const view=axis===1?'top':'front';
  if(views==='standard'||views===view)
    return viewPositions(model,'mm',views,paper.width,paper.height,paper.scale)[view];
}

/** Place the cut beside the views, keeping its actual model coordinates.
 * The user can move the preview or choose a different plane before insertion. */
export function modelSectionLayout(model:CadRenderModel,views:Layout|undefined,paper:Paper,
  letter:string,list:readonly DraftEntity[]):SectionLayout {
  const {minX,maxX,minY,maxY,minZ,maxZ}=model.bounds;
  const axis=views==='front'?0:1,offset=axis?(minY+maxY)/2:(minX+maxX)/2;
  const {width,height,scale}=paper;
  const w=(axis?maxX-minX:maxY-minY)/2,h=(maxZ-minZ)/2;
  const box=list.map(e=>{
    const xs=e.points.map(p=>p[0]),ys=e.points.map(p=>p[1]);
    return [Math.min(...xs),Math.max(...xs),Math.min(...ys),Math.max(...ys)];
  });
  const xMin=20/scale+w,xMax=(width-5)/scale-w,yMin=(paper.stamp??5)/scale+h,yMax=(height-17)/scale-h;
  const clamp=(n:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,Math.round(n/scale)));
  const choices:Point[]=[];
  for(const fy of [.64,.43,.83])for(const fx of [.79,.23,.5])
    choices.push([clamp(width*fx,xMin,xMax),clamp(height*fy,yMin,yMax)]);
  const origin=choices.find(([x,y])=>box.every(([l,r,b,t])=>
    x+w+5/scale<l||x-w-5/scale>r||y+h+14/scale<b||y-h-5/scale>t))??choices[0];
  const anchor=projectionAnchor(model,views,paper,axis);
  return {axis,offset,letter,origin,reference:!!anchor,anchor,hatch:true,flip:false,angle:45,pitch:3};
}

/** Rebuild only this drawing's sections of the pinned part. Stage every
 * replacement before touching the page, preserving unrelated sheet geometry. */
export function refreshSections(sheet:CadDrawingSheet,model:CadRenderModel,part:SectionBinding['part'],
  owner:string,views?:Layout,fromLinkedSheet=false):void {
  if(!owner||!part.id)return;
  const [a,b]=sheetFormats[sheet.format],portrait=sheet.orientation==='portrait';
  const paper={width:portrait?a:b,height:portrait?b:a,scale:sheet.scale,stamp:sheet.stamp.form==='2a'?20:60};
  const replacements=new Map<string,DraftEntity[]>();
  const removed=new Set<CadDraftId>();
  for(const row of sheet.entities){
    const key=row.sectionKey,prior=row.sectionView;
    if(!key||!prior||prior.part.id!==part.id)continue;
    // Save As creates a new project ID. Once the source has been verified
    // against the sheet, carry its cuts to the new copy in the same edit.
    if(prior.owner!==owner&&(!fromLinkedSheet||!prior.owner))continue;
    const {binding,group}=checkedSection(sheet.entities,key);
    if(binding.part.documentId!==part.documentId||part.revision<binding.part.revision)
      throw Error('Исходная деталь сечения заменена или устарела. Проверьте связь с моделью.');
    const layout={...binding.layout};
    if(layout.anchor){
      layout.anchor=projectionAnchor(model,views,paper,layout.axis);
      if(!layout.anchor)throw Error('Потеряна связь с опорной проекцией. Выберите новый вид для сечения.');
    }
    const items=sheetSection(model,layout,paper,sheet.entities);
    if(row.layer)for(const item of items)item.layer=row.layer;
    const lines=bindSection(items,key,{owner,part:{...part},layout,scale:paper.scale});
    // Never transfer a dimension constraint to a different cut by array index.
    const changed=lines[0].sectionView!.signature!==binding.signature;
    if(changed)for(const e of group)removed.add(e.id);
    replacements.set(key,lines.map((g,i)=>({...g,id:changed?createCadId<CadDraftId>('draft'):group[i].id})));
  }
  if(!replacements.size)return;
  if(sheet.entities.some(e=>e.source&&removed.has(e.source)||e.links?.some(p=>p&&removed.has(p.id))))
    throw Error('На изменяемое сечение опирается размер. Снимите его привязку перед перестроением.');
  sheet.entities=sheet.entities.flatMap(e=>{
    const next=e.sectionKey&&replacements.get(e.sectionKey);
    return next?(e.sectionView?next:[]):[e];
  });
}
