import type {CadApplication} from '../contracts/application';
import type {CadCommand} from '../contracts/commands';
import type {CadPartDocument} from '../contracts/document';
import {objectsOf, type Item} from '../contracts/objects';

/** A command and its replay belong to one undo frame. Never discard work from
 * a later edit or another project if a worker answers after a tab change. */
export async function commitPartEdit(app:CadApplication,part:Readonly<CadPartDocument>,
  command:CadCommand<'sketch.change'|'feature.construction'|'feature.objects'|'feature.editParameter'|'part.dimension.setValue'|'feature.material'|'feature.remove'|'feature.configure'|'part.color'>):Promise<boolean>{
  if(app.getDocument()!==part)return false;
  const result=await app.execute(command);
  if(!result.ok)throw Error(result.error?.message??'Не удалось применить изменение');
  if(app.getDocument()!==part)return false;
  if(!result.changed)return true;
  const source=objectsOf(part);
  const feature=command.id==='feature.editParameter'?part.features.find(f=>f.id===command.payload.featureId):undefined;
  const parameters=feature?.parameters;
  const dimension=command.id==='part.dimension.setValue'?part.dimensions.find(d=>d.id===command.payload.dimensionId):undefined;
  const value=dimension?.value;
  const metadata=part.metadata,constructions=part.constructions,features=part.features;
  const entities=command.id==='sketch.change'?part.sketches.find(s=>s.id===command.payload.sketchId)?.entities:undefined;
  const current=()=>part.constructions===constructions&&app.getDocument()===part&&source===objectsOf(part)&&feature?.parameters===parameters&&
    dimension?.value===value&&part.metadata===metadata&&(command.id!=='feature.remove'||part.features===features)&&
    (command.id!=='sketch.change'||part.sketches.some(s=>s.entities===entities));
  try{
    const rebuilt=await app.execute({id:'document.rebuild',payload:{}});
    if(!current()||rebuilt.error?.code==='CAD_OPERATION_SUPERSEDED')return false;
    if(!rebuilt.ok)throw Error(rebuilt.error?.message??'Проверьте размеры и привязки');
    return true;
  }catch(error){
    if(!current())return false;
    const restored=await (app.discardLastChange?.()??app.undo());
    if(!restored.ok)throw Error('Не удалось восстановить построение. Проверьте историю детали');
    const ref=error instanceof Error&&error.message.match(/^(.*?)\s*:\s*stable (edge|face) reference unresolved/);
    if(ref)throw Error('Не удалось однозначно определить '+(ref[2]==='edge'?'ребро':'грань')+
      ' для операции «'+ref[1]+'». Прежняя модель восстановлена. Проверьте размеры.');
    throw error;
  }
}

export function commitSourceObjects(app:CadApplication,part:Readonly<CadPartDocument>,objects:Item[],
  pathEdits?:import('../contracts/patternRoute').PathEdit[]){
  return commitPartEdit(app,part,{id:'feature.objects',payload:{objects,...(pathEdits?.length&&{pathEdits})}});
}
