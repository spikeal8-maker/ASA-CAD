import type { CadProjectHost } from '../contracts/application';
import type { CadPartDocument } from '../contracts/document';
import {createCadMutationId} from '../host/CadMutationId';
import {sameSolid} from '../host/LocalDrawingLinks';
import type { DrawingLink, SolidRecipe } from '../application/DrawingSolidRecipe';
import type { DraftDocument } from '../contracts/drafting';
import type { LocalCadProjects, LocalCadProject } from '../host/LocalCadProjects';
import type { CadEditorMode } from './editorModes';

type Validate=(part:CadPartDocument)=>Promise<unknown>;
type Message=(text:string,error?:boolean)=>void;
const validate:Validate=async part=>(await import('./projectDrawing')).previewSolid(part);
const reason=(error:unknown)=>error instanceof Error?error.message:String(error);

/** Re-evaluate only previously associated local parts. The catalog checks both
 * revisions again at commit time, after the asynchronous B-Rep build. */
export async function refreshDrawingPart(catalog:LocalCadProjects,id:string,check:Validate=validate){
  const link=catalog.link(id);
  if(!link)return false;
  const source=await catalog.host(link.source,'kompas').load();
  if(source.document.kind!=='drawing'&&source.document.kind!=='fragment'||source.document.documentId!==link.documentId)
    throw Error('Связанный чертёж заменён.');
  if(source.revision===link.revision)return false;
  if(source.revision<link.revision)throw Error('Версия исходного чертежа устарела.');
  const target=await catalog.host(id,'kompas').load();
  if(target.document.kind!=='part')throw Error('Связанная деталь заменена.');
  const {updateSolid}=await import('../application/DrawingSolidRecipe');
  const next=updateSolid(source.document,target.document,link);
  if(JSON.stringify(next.sketches)===JSON.stringify(target.document.sketches)&&
    JSON.stringify(next.features)===JSON.stringify(target.document.features)){
    catalog.links.advance(id,target.revision,{link,revision:source.revision});
    return 'unchanged' as const;
  }
  await check(next);
  const latest=catalog.link(id);
  if(latest?.revision===source.revision)return false;
  const writer=catalog.host(id,'kompas',{link,revision:source.revision});
  await writer.save({document:next,baseRevision:target.revision,mutationId:createCadMutationId()});
  return true;
}

export type LinkedPart=LocalCadProject & {link:DrawingLink};

/** Explicit replacement after a successful preview. Reject stale or detached
 * previews, even when the new document has the same title as the old one. */
export async function reviseLinkedPart(catalog:LocalCadProjects,target:LinkedPart,from:string,doc:DraftDocument,
  recipe:SolidRecipe,preview:CadPartDocument){
  const {link,id}=target;
  if(link.source!==from||link.documentId!==doc.documentId||link.recipe.sheet!==recipe.sheet)
    throw Error('Связь с исходным листом изменилась.');
  const saved=await catalog.host(id,target.mode).load();
  if(saved.revision!==target.revision||saved.document.kind!=='part'||saved.document.documentId!==target.documentId)
    throw Error('Деталь изменилась. Откройте настройки заново.');
  const {updateSolid}=await import('../application/DrawingSolidRecipe');
  const next=updateSolid(doc,saved.document,{...link,recipe});
  if(!sameSolid(next,preview))throw Error('Предпросмотр устарел. Повторите построение.');
  const current=catalog.links.create({id:from,doc,recipe});
  const writer=catalog.host(id,target.mode,{link,revision:current.revision,recipe});
  await writer.save({document:next,baseRevision:saved.revision,mutationId:createCadMutationId()});
}

/** Never report a committed source save as failed if a dependent part cannot rebuild. */
export function linkedDrawingHost(catalog:LocalCadProjects,id:string,mode:()=>CadEditorMode,
  report:Message,check:Validate=validate):CadProjectHost{
  const host=catalog.host(id,mode);
  return {
    async load(){
      try{
        const status=await refreshDrawingPart(catalog,id,check);
        if(status===true)report('Деталь перестроена по чертежу.');
        if(status==='unchanged')report('Связь обновлена. Геометрия детали не изменилась.');
      }catch(e){report('Открыта последняя сохранённая деталь. '+reason(e),true);}
      return host.load();
    },
    async save(input){
      const linked=!!catalog.link(id);
      const result=await host.save(input);
      try{
        if(input.document.kind==='drawing'||input.document.kind==='fragment'){
          const failures:string[]=[];
          let updated=0,unchanged=0;
          for(const target of catalog.linkedParts(id)){
            try{
              const status=await refreshDrawingPart(catalog,target,check);
              if(status===true)updated++;
              if(status==='unchanged')unchanged++;
            }
            catch(e){failures.push(reason(e));}
          }
          if(failures.length)report('Чертёж сохранён. Не обновлено деталей — '+failures.length+'. '+failures[0],true);
          else if(updated)report('Чертёж сохранён. Перестроено деталей — '+updated+'.');
          else if(unchanged)report('Чертёж сохранён. Геометрия связанных деталей не изменилась.');
        }else if(linked&&!catalog.link(id))report('Сохранены ручные изменения. Связь с чертежом отключена.');
      }catch(e){report('Документ сохранён. Не удалось проверить связи. '+reason(e),true);}
      return result;
    }
  };
}
