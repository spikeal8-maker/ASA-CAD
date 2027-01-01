import {resolveRules,validateTable,type Table} from '../contracts/configurations';
import type {CadCommand} from '../contracts/commands';
import type {CadPartDocument} from '../contracts/document';
import type {CadRuntimeAdapter,CadRuntimeRequest} from '../contracts/runtime';
import type {CadSketchSolverAdapter} from '../contracts/sketchSolver';
import {prepareCommand} from './PreparedCommand';

type Runtime=CadRuntimeAdapter&{readonly profileSolver?:CadSketchSolverAdapter};
type Activate=CadCommand<'feature.configure'>;
type Refresh=(part:CadPartDocument,before:CadPartDocument,cmd:Activate)=>Promise<void>;

// The active part may have disjoint cutters even when another saved variant
// uses one bore to widen the other. Activate every distinct parameter set on
// private copies, using the same drivers, rules and associations as the UI.
export async function verifyHistoryConfigurations(before:CadPartDocument,after:CadPartDocument,
  runtime:Runtime,owner:CadRuntimeRequest,shared:CadSketchSolverAdapter|undefined,refresh:Refresh){
  const raw=before.metadata.configurations;
  if(raw===undefined)return;
  let table:Table;
  try{
    table=JSON.parse(String(raw));
    validateTable(table);
  }catch{throw Error('Не удалось проверить сохранённые конфигурации. Перестановка отменена.');}
  const current=()=>{if(!owner.isCurrent())throw Error('Документ изменился.');};
  async function activate(source:CadPartDocument,cmd:Activate){
    current();
    const copy=structuredClone(source);
    const prepared=prepareCommand(copy,cmd,shared,runtime);
    await prepared.solver?.init();
    current();
    const result=prepared.apply();
    if(!result.ok)throw Error(result.error?.message??'Не удалось применить значения параметров.');
    if(!result.changed)return source;
    await refresh(copy,source,cmd);
    current();
    return copy;
  }
  const seen=new Set<string>();
  for(const [index,row] of table.rows.entries()){
    try{
      const {values}=resolveRules(row,table.rules);
      const key=JSON.stringify(Object.keys(values).sort().map(k=>[k,values[k]]));
      if(seen.has(key))continue;
      seen.add(key);
      const cmd:Activate={id:'feature.configure',payload:{table,activate:index}};
      const a=await activate(before,cmd),b=await activate(after,cmd);
      if(a===before&&b===after)continue; // Already checked the active pair.
      if(JSON.stringify(a.constructions)!==JSON.stringify(b.constructions)||
        a.sketches.some((s,i)=>s.id!==b.sketches[i]?.id||
          JSON.stringify(s.entities)!==JSON.stringify(b.sketches[i].entities)))
        throw Error('Изменилась геометрия связанного построения.');
      if(!runtime.verifyHistoryMove)throw Error('Проверка геометрии недоступна.');
      await runtime.verifyHistoryMove(a,b,owner);
      current();
    }catch(error){
      const reason=error instanceof Error?error.message:'Не удалось проверить геометрию.';
      throw Error('Перестановка отменена. Конфигурация «'+row.name+'». '+reason);
    }
  }
}
