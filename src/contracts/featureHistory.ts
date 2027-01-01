import type {CadFeature,CadPartDocument} from './document';
import type {CadFeatureId} from './ids';
import type {Item} from './objects';
import {validateTable,type Table} from './configurations';

export type HistoryChange={featureId:CadFeatureId}&(
  {op:'rename';name:string}|{op:'suppress'|'restore'|'up'|'down'}
);
export type HistoryAction=HistoryChange['op']|'remove';

function incomplete(part:Readonly<CadPartDocument>){
  if(part.features.some(f=>!Array.isArray(f.inputReferences)))
    return 'В истории отсутствуют данные о связях. Изменение операций недоступно';
}

function usedBy(part:Readonly<CadPartDocument>,ids:ReadonlySet<string>,includeSuppressed:boolean){
  const owned=new Set<string>();
  for(const r of part.stableReferences)if(r.ownerFeatureId&&ids.has(r.ownerFeatureId))owned.add(r.id);
  const dependent=part.features.find(other=>!ids.has(other.id)&&(includeSuppressed||!other.suppressed)&&
    other.inputReferences.some(id=>owned.has(id)));
  if(dependent)return 'От операции зависит «'+dependent.name+'»';
  for(const s of part.sketches){
    if(owned.has(s.support))return 'Операция служит опорой эскиза «'+s.name+'»';
    if(s.projections?.some(link=>ids.has(link.owner)))return 'Связанная проекция в эскизе «'+s.name+'»';
  }
  const curve=part.constructions?.find(c=>c.link?.owner&&ids.has(c.link.owner));
  if(curve)return 'От операции зависит кривая «'+curve.name+'»';
  const source=part.features.find(item=>item.type==='objects'&&!ids.has(item.id));
  if(source){
    const linked=(item:Item):boolean=>item.children?item.children.some(linked):!!item.planeSupport&&ids.has(item.planeSupport);
    for(const entries of [source.parameters.objects,source.parameters.excluded]){
      if(Array.isArray(entries)&&entries.some(linked))return 'На грани размещены фигуры ASA 3D';
    }
  }
}

/** A batch can include dependent features, never an orphaned sketch, workplane
 * or design-table column. All s: columns belong to the single object tree. */
export function removalBlocker(part:Readonly<CadPartDocument>,ids:ReadonlySet<CadFeatureId>){
  const reason=incomplete(part)??usedBy(part,ids,true);
  if(reason)return reason;
  const raw=part.metadata.configurations;
  if(raw===undefined)return;
  let table:Table;
  try{
    table=JSON.parse(String(raw));
    validateTable(table);
  }catch{return 'Сохранённая таблица конфигураций повреждена. Удаление недоступно';}
  const prefixes=Array.from(ids,id=>'f:'+id+':');
  const objects=part.features.some(f=>f.type==='objects'&&ids.has(f.id));
  const uses=(key:string)=>objects&&key.startsWith('s:')||prefixes.some(prefix=>key.startsWith(prefix));
  if(table.rows.some(row=>Object.keys(row.values).some(uses))||table.rules.some(r=>uses(r.from)||uses(r.to)))
    return 'Сначала удалите связанные строки и правила из таблицы конфигураций';
}

function missingSource(part:Readonly<CadPartDocument>,index:number){
  const f=part.features[index];
  const sketch=part.sketches.find(s=>s.id===f.parameters.sketchId);
  if(!sketch&&['extrude','revolve','cut-extrude','cut-revolve'].includes(f.type))return 'Не найден исходный эскиз';
  const refs=new Set<string>(f.inputReferences);
  if(sketch&&!['XY','YZ','XZ'].includes(sketch.support))refs.add(sketch.support);
  for(const id of refs){
    const r=part.stableReferences.find(ref=>ref.id===id);
    if(!r)return 'Не найдена ссылка на исходную геометрию';
    if(!r.ownerFeatureId)continue;
    const owner=part.features.findIndex(item=>item.id===r.ownerFeatureId);
    if(owner<0||owner>=index)return 'Не найдена предшествующая операция опоры';
    if(part.features[owner].suppressed)return 'Сначала включите «'+part.features[owner].name+'»';
  }
}

// Two additions or two fixed cutters commute. A blind bore starting on
// the current stock, a blend or a face edit may change its target if moved.
function family(f:CadFeature){
  if(f.type==='extrude'||f.type==='revolve')return 'add';
  if(f.type==='cut-revolve'||f.type==='cut-extrude'&&f.parameters.end==='through-all'&&!f.parameters.hole)return 'cut';
}

/** Identical preflight for the history menu and the application command.
 * The kernel still has to verify the resulting topology on replay. */
export function historyBlocker(part:Readonly<CadPartDocument>,featureId:CadFeatureId,op:HistoryAction):string|undefined{
  const index=part.features.findIndex(f=>f.id===featureId);
  if(index<0)return 'Операция отсутствует. Откройте историю заново';
  const reason=incomplete(part);
  if(reason)return reason;
  if(part.features.findIndex((f,i)=>i>index&&f.id===featureId)>=0)return 'В истории повторяется идентификатор операции';
  const f=part.features[index];
  if(op==='rename')return;
  if(op==='restore')return !f.suppressed?'Операция уже включена':missingSource(part,index);
  if(index===0)return 'Исходное тело должно оставаться первым и участвовать в расчёте';
  if(op==='suppress')return f.suppressed?'Операция уже отключена':usedBy(part,new Set([featureId]),false);
  if(op==='remove')return removalBlocker(part,new Set([featureId]));
  if(op!=='up'&&op!=='down')return 'Неизвестное действие с историей';
  const neighbor=index+(op==='up'?-1:1);
  if(neighbor<1)return 'Перенести выше исходного тела нельзя';
  if(neighbor>=part.features.length)return 'Это последняя операция';
  const adjacent=part.features[neighbor];
  if(f.suppressed||adjacent.suppressed)return 'Сначала включите обе операции';
  if(!family(f)||family(f)!==family(adjacent))
    return 'Менять местами можно два независимых добавления или два независимых выреза';
  return missingSource(part,index)??missingSource(part,neighbor)??
    usedBy(part,new Set([featureId]),true)??usedBy(part,new Set([adjacent.id]),true);
}
