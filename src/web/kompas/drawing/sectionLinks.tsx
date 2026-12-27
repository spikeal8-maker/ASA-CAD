import { useLayoutEffect, useRef } from 'react';
import { sectionAnchor, type SolidRecipe } from '../../../application/DrawingSolidRecipe';
import { sheetSection } from '../../../application/SheetSection';
import { modelLink } from '../../../application/ModelProjection';
import { previewSection } from '../../../browser/projectDrawing';
import type { CadApplication } from '../../../contracts/application';
import { baseLayer } from '../../../contracts/draftLayers';
import type { DraftEntity, DraftGeometry } from '../../../contracts/drafting';
import type { CadPartDocument } from '../../../contracts/document';
import type { CadRenderModel } from '../../../contracts/render';
import { bindSection, checkedSection, type SectionBinding } from '../../../contracts/sheetSection';
import type { LocalEditorContext } from '../../launcher/LocalEditorContext';
import type { DraftController } from './useDraftCommands';
import { paperSize } from './SheetFrame';

export type Catalog=NonNullable<React.ContextType<typeof LocalEditorContext>>;
export type PartRef=SectionBinding['part'];
export type Seed={recipe:SolidRecipe;model:CadRenderModel;part:CadPartDocument;target?:PartRef;
  axis:0|1|2;offset:number;done():void};
export const paperFor=(c:DraftController)=>({...paperSize(c.sheet),stamp:c.sheet?(c.sheet.stamp.form==='2a'?20:60):undefined});
export const sectionItems=(items:DraftGeometry[],layer:string|undefined,key:string,info:Omit<SectionBinding,'signature'>)=>
  bindSection(items.map(g=>!layer||layer===baseLayer?g:{...g,layer}),key,info);

export async function savedPart(local:Catalog,ref:PartRef){
  const doc=await local.session.part(ref.id,ref.revision);
  if(doc.documentId!==ref.documentId)throw Error('Деталь заменена. Выберите источник заново.');
  return doc;
}

export async function replaceSections(app:CadApplication,c:DraftController,old:DraftEntity[],add:DraftGeometry[]){
  const r=await app.execute({id:'draft.batch',payload:{sheetId:c.sheet?.id,remove:old.map(g=>g.id),add}});
  if(!r.ok)throw Error(r.error?.message??'Ошибка изменения сечения');
}

// Only update the clean, active sheet. One reversible change, never an implicit save.
// Re-read both revisions after asynchronous tessellation and guard the drawing identity.
export function useSectionRefresh(app:CadApplication,c:DraftController,local:Catalog|null,dirty:boolean,paused:boolean){
  const doc=app.getDocument(),sheet=c.sheet;
  const applied=useRef(new Set<string>());
  useLayoutEffect(()=>{
    if(!local||dirty||paused||doc.kind!=='fragment'&&!sheet)return;
    const owner=local.session.active;
    const all=doc.kind==='fragment'?doc.entities:sheet!.entities;
    // The projected sheet has a single atomic refresh with its own cuts.
    const source=modelLink(doc);
    const candidates=all.filter(e=>e.sectionKey&&e.sectionView?.owner===owner&&e.sectionView.part.id&&
      e.sectionView.part.id!==source?.projectId);
    if(!candidates.length)return;
    let live=true;
    // The editor tracks its saved revision separately from kernel mutation state.
    const active=()=>live&&doc===app.getDocument();
    async function update(catalog:Catalog){
      const parts=catalog.projects().filter(p=>p.kind==='part'&&!p.legacy);
      const recipes=doc.kind==='fragment'||doc.kind==='drawing'?catalog.session.associated(doc,sheet?.id):[];
      const cache=new Map<string,CadRenderModel>(),paper=paperFor(c);
      const remove:DraftEntity[]=[],add:DraftGeometry[]=[],tokens:string[]=[],used:PartRef[]=[];
      const warnings:string[]=[];
      for(const row of candidates){
        if(!active())return;
        try{
          const key=row.sectionKey!,prior=row.sectionView!,ref=prior.part;
          const part=parts.find(p=>p.id===ref.id&&p.documentId===ref.documentId);
          if(!part||part.revision<ref.revision)throw Error('Не найдена исходная версия детали.');
          const layout={...prior.layout};
          if(layout.anchor){
            const recipe=recipes.find(p=>p.id===ref.id)?.link.recipe;
            const anchor=sectionAnchor(recipe,c.list,layout.axis);
            if(!anchor)throw Error('Потеряна связь с опорной проекцией. Выберите новый вид.');
            layout.anchor=anchor;
          }
          if(part.revision===ref.revision&&prior.scale===paper.scale&&String(layout.anchor)===String(prior.layout.anchor))continue;
          const token=[owner,key,prior.signature,part.id,part.revision,paper.scale,layout.anchor].join('/');
          if(applied.current.has(token))continue;
          const {binding,group}=checkedSection(all,key);
          const model=cache.get(part.id)??await previewSection(await savedPart(catalog,part));
          cache.set(part.id,model);
          const items=sheetSection(model,layout,paper,c.list);
          const next={...ref,revision:part.revision};
          const lines=sectionItems(items,row.layer,key,{...binding,layout,part:next,scale:paper.scale});
          if(remove.length+group.length>500||add.length+lines.length>500)throw Error('Перестройте остальные сечения отдельно.');
          add.push(...lines);remove.push(...group);tokens.push(token);used.push(next);
        }catch(e){warnings.push((e as Error).message);}
      }
      if(!active())return;
      if(add.length){
        await Promise.all(used.map(part=>savedPart(catalog,part)));
        if(!active())return;
        await replaceSections(app,c,remove,add);
        for(const t of tokens)applied.current.add(t);
      }
      if(warnings.length)c.warn('Сечение не обновлено. '+warnings[0]);
      else if(add.length)c.warn('Сечения перестроены. Сохраните изменения чертежа.');
    }
    void update(local).catch(e=>{if(active())c.warn('Сечение не обновлено. '+e.message);});
    return ()=>{live=false;};
  },[doc,sheet,app,dirty,local?.session.active,paused]);
}
