import { useTabMemory } from './TabMemory';
import { modelLink } from '../../application/ModelProjection';
import { reviseLinkedPart, type LinkedPart } from '../../browser/LinkedDrawingHost';
import type { SolidRecipe } from '../../application/DrawingSolidRecipe';
import { useEffect, useRef, useState } from 'react';
import { CAD_MODES, localCadEditorPath, type CadEditorMode } from '../../browser/editorModes';
import type { CadClientRoute } from '../../browser/routes';
import type { CadDocumentKind, CadPartDocument } from '../../contracts/document';
import type { DraftDocument } from '../../contracts/drafting';
import {sameSolid} from '../../host/LocalDrawingLinks';
import type { LocalCadProject, LocalCadProjects } from '../../host/LocalCadProjects';
import type { CadHistoryNavigation } from './CadHistoryNavigation';

type Tab={id:string; mode:CadEditorMode; dirty:boolean; title:string; kind:CadDocumentKind};
export type ProjectTabs=NonNullable<ReturnType<typeof useProjectTabs>>;
const sessionKey='asa-cad:open-local-tabs:v1';
function restore(catalog:LocalCadProjects):Tab[] {
  try {
    const ids:unknown=JSON.parse(sessionStorage.getItem(sessionKey)??'[]');
    if(!Array.isArray(ids)||!ids.length)return [];
    const projects=new Map(catalog.list(()=>undefined).map(p=>[p.id,p]));
    const restored=new Map<string,Tab>();
    for(const item of ids){
      // Older sessions stored just the project ID.
      const p=projects.get(typeof item==='string'?item:item?.id);
      if(!p||restored.has(p.id))continue;
      const preferred=CAD_MODES.find(m=>m.id===item?.mode&&m.available&&m.launch.kind==='local')?.id;
      const mode=preferred&&(p.kind==='part'||((p.kind==='drawing'||p.kind==='fragment')&&preferred!=='vassalite'))
        ?preferred:p.mode;
      restored.set(p.id,{id:p.id,title:p.title,mode,kind:p.kind,dirty:false});
    }
    return [...restored.values()];
  } catch {return [];}
}
/** Only IDs and presentation choices survive reload. Document content stays with the project host. */
export function useProjectTabs(route:CadClientRoute, navigation:Pick<CadHistoryNavigation,'go'>, catalog:LocalCadProjects) {
  const [tabs,put]=useState<Tab[]>(()=>route.kind==='local-editor'?restore(catalog):[]);
  const layout=JSON.stringify(tabs.map(({id,mode})=>({id,mode})));
  useEffect(()=>{
    if(route.kind==='editor')return;
    try {sessionStorage.setItem(sessionKey,layout);}
    catch { /* Storage may be unavailable in private browsing. */ }
  },[layout,route.kind]);
  const pending=useRef<{apply():Promise<boolean>}|null>(null);
  const {memory,camera}=useTabMemory(route.kind==='local-editor'?route.projectId:null,tabs);
  if(route.kind!=='local-editor')return null;
  const active=route.projectId;
  const current=tabs.find(t=>t.id===active);
  const mode=route.mode;
  const switchTab=(current?.kind==='drawing'||current?.kind==='fragment');
  function show(tab:Tab) {
    put(list=>{
      const old=list.find(t=>t.id===tab.id);
      if(old&&old.kind===tab.kind&&old.mode===tab.mode&&old.dirty===tab.dirty&&old.title===tab.title)return list;
      const next=list.map(t=>t.id===tab.id?tab:t.dirty?{...t,dirty:false}:t);
      if(!next.some(t=>t.id===tab.id))next.push(tab);
      return next;
    });
  }
  function destination(tab:Pick<Tab,'id'|'mode'>) {
    const preferred=tabs.find(t=>t.id===tab.id)?.mode??tab.mode;
    return localCadEditorPath(preferred,tab.id);
  }
  function linkedEdit() {
    return current?.dirty && current.kind==='part' && !!catalog.link(active);
  }
  function focus(tab:Tab) {
    if(tab.id!==active) void navigation.go(destination(tab),undefined,switchTab||current?.kind==='part'&&!linkedEdit());
  }
  function close(id:string) {
    const remove=()=>{put(list=>list.filter(t=>t.id!==id));return true;};
    if(id!==active){remove();return;}
    const i=tabs.findIndex(t=>t.id===id), next=tabs[i+1]??tabs[i-1];
    void navigation.go(next?localCadEditorPath(next.mode,next.id):'/',remove);
  }
  function associated(doc:DraftDocument,sheet?:string){
    const projects=catalog.list(()=>undefined);
    return projects.flatMap(p=>{
      if(p.kind!=='part'||p.legacy)return [];
      const link=catalog.link(p.id);
      return link&&link.source===active&&link.documentId===doc.documentId&&link.recipe.sheet===sheet?[{...p,link}]:[];
    });
  }
  async function revise(target:LinkedPart,doc:DraftDocument,recipe:SolidRecipe,preview:CadPartDocument){
    await reviseLinkedPart(catalog,target,active,doc,recipe,preview);
    await navigation.go(destination(target),undefined,switchTab);
  }
  async function matching(preview:CadPartDocument){
    const choices:LocalCadProject[]=[];
    for(const p of catalog.list(()=>undefined)){
      if(p.kind!=='part'||p.legacy||catalog.link(p.id))continue;
      const saved=await catalog.host(p.id,p.mode).load();
      if(saved.document.kind==='part'&&sameSolid(saved.document,preview))choices.push(p);
    }
    return choices;
  }
  function attach(preview:CadPartDocument,target:LocalCadProject,doc:DraftDocument,recipe:SolidRecipe){
    let failure:unknown;
    return navigation.go(destination(target),()=>{
      try{catalog.links.attach(target.id,target.revision,preview,{id:active,doc,recipe});return true;}
      catch(e){failure=e;return false;}
    },switchTab).then(()=>{if(failure)throw failure;});
  }
  function copy(doc:DraftDocument|CadPartDocument|import('../../contracts/document').CadAssemblyDocument,title:string,open:boolean,from?:{doc:DraftDocument;recipe:SolidRecipe}) {
    const id=crypto.randomUUID();
    const editor=doc.kind==='assembly'?'kompas':mode;
    const store=()=>{
      const link=modelLink(doc);
      if(link?.host==='local'&&link.projectId===active){
        // Navigation just committed the source. Pin that saved revision.
        const source=catalog.list(()=>undefined).find(p=>p.id===active&&p.documentId===link.documentId);
        if(!source)throw Error('Сохраните исходную модель перед созданием чертежа.');
        link.revision=source.revision;
        const ref=doc.linkedDocuments.find(p=>p.projectId===active&&p.documentId===link.documentId);
        if(ref)ref.revision=source.revision;
      }
      if(doc.kind==='assembly'){
        const source=catalog.list(()=>undefined).find(p=>p.id===active);
        for(const row of doc.occurrences)if(row.source.projectId===active){
          if(!source||source.documentId!==row.source.documentId)throw Error('Сохраните исходную модель перед созданием сборки.');
          row.part=catalog.assemblySnapshot(active,source.revision);
          row.source={...row.source,revision:source.revision,projectId:'local:'+active,versionId:'local:'+source.revision};
        }
      }
      catalog.copyDraft(doc,id,title,editor,from&&{...from,id:active});return true;
    };
    if(open){
      let failure:unknown;
      return navigation.go(localCadEditorPath(editor,id),()=>{
        try{return store();} catch(err){failure=err;return false;}
      },true).then(()=>{if(failure)throw failure;});
    }
    store();
    put(list=>[...list,{id,mode:editor,dirty:false,title,kind:doc.kind}]);
    return Promise.resolve();
  }
  async function part(id:string,revision:number) {
    const saved=await catalog.host(id,'kompas').load();
    if(saved.document.kind!=='part'||saved.revision!==revision)throw Error('Деталь изменилась. Откройте список заново.');
    return saved.document;
  }
  return {active,mode,memory,camera,linkedEdit,tabs,switchTab,pending,focus,close,copy,part,attach,matching,associated,revise,update:(title:string,kind:CadDocumentKind,dirty:boolean)=>
    show({id:active,mode:route.mode,dirty,title,kind})};
}
