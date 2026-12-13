import { useRef, useState } from 'react';
import { localCadEditorPath, type CadEditorMode } from '../../browser/editorModes';
import type { CadClientRoute } from '../../browser/routes';
import type { CadDocumentKind } from '../../contracts/document';
import type { DraftDocument } from '../../contracts/drafting';
import type { LocalCadProjects } from '../../host/LocalCadProjects';
import type { CadHistoryNavigation } from './CadHistoryNavigation';

type Tab={id:string; mode:CadEditorMode; dirty:boolean; title:string; kind:CadDocumentKind};
export type ProjectTabs=NonNullable<ReturnType<typeof useProjectTabs>>;
/** Only tab metadata lives here. The project host owns documents. Reload starts a fresh session. */
export function useProjectTabs(route:CadClientRoute, navigation:Pick<CadHistoryNavigation,'go'>, catalog:LocalCadProjects) {
  const [tabs,put]=useState<Tab[]>([]);
  const pending=useRef<{apply():Promise<boolean>}|null>(null);
  if(route.kind!=='local-editor')return null;
  const active=route.projectId;
  function show(tab:Tab) {
    put(list=>{
      const next=list.map(t=>t.id===tab.id?tab:t.dirty?{...t,dirty:false}:t);
      if(!next.some(t=>t.id===tab.id))next.push(tab);
      return next;
    });
  }
  function focus(tab:Tab) {if(tab.id!==active) void navigation.go(localCadEditorPath(tab.mode,tab.id));}
  function close(id:string) {
    const remove=()=>{put(list=>list.filter(t=>t.id!==id));return true;};
    if(id!==active){remove();return;}
    const i=tabs.findIndex(t=>t.id===id), next=tabs[i+1]??tabs[i-1];
    void navigation.go(next?localCadEditorPath(next.mode,next.id):'/',remove);
  }
  function copy(doc:DraftDocument,title:string,open:boolean) {
    const id=crypto.randomUUID();
    const store=()=>{catalog.copyDraft(doc,id,title);return true;};
    if(open){
      let failure:unknown;
      return navigation.go(localCadEditorPath('kompas',id),()=>{
        try{return store();} catch(err){failure=err;return false;}
      }).then(()=>{if(failure)throw failure;});
    }
    store();
    put(list=>[...list,{id,mode:'kompas',dirty:false,title,kind:doc.kind}]);
    return Promise.resolve();
  }
  async function part(id:string,revision:number) {
    const saved=await catalog.host(id,'kompas').load();
    if(saved.document.kind!=='part'||saved.revision!==revision)throw Error('Деталь изменилась. Откройте список заново.');
    return saved.document;
  }
  return {active,tabs,pending,focus,close,copy,part,update:(title:string,kind:CadDocumentKind,dirty:boolean)=>
    show({id:active,mode:route.mode,dirty,title,kind})};
}
