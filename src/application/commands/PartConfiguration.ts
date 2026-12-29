import {drivers,resolveRules,validateTable,type Configure} from '../../contracts/configurations';
import {validateCadDocument,type CadPartDocument} from '../../contracts/document';
import {objectsOf} from '../../contracts/objects';
import {objectsFeature} from './ObjectsFeature';
import {editOperation} from './EditOperation';

/** Stage edits on a detached document. Apply the same object and operation
 * validation and stable-reference updates as the regular modeling dialogs. */
export function configure(part:CadPartDocument,{table,activate}:Configure){
  if(part.metadata.configurations!==undefined){
    try{validateTable(JSON.parse(String(part.metadata.configurations)));}
    catch{throw Error('Сохранённая таблица повреждена или несовместима. Она оставлена без изменений');}
  }
  validateTable(table);
  const draft=structuredClone(part);
  if(activate!==undefined){
    const row=table.rows[activate];
    if(!Number.isInteger(activate)||!row)throw Error('Выберите конфигурацию');
    const {values}=resolveRules(row,table.rules);
    const fields=drivers(part);
    const active=fields.filter(d=>Object.hasOwn(values,d.id));
    if(!active.length||active.length!==Object.keys(values).length)
      throw Error('Исходные операции изменились. Снимите текущие размеры заново');
    const source=objectsOf(draft);
    if(source){
      const objects=structuredClone(source);
      for(const field of active.filter(f=>f.item)){
        const shape=objects.find(i=>i.id===field.item)?.shape;
        if(!shape)throw Error('Тело больше не существует');
        const key=field.key as 'width'|'length'|'height';
        shape[key]=values[field.id];
      }
      objectsFeature(draft,{id:'feature.objects',payload:{objects}});
    }
    for(const f of draft.features){
      const changes=active.filter(d=>d.feature===f.id&&d.value!==values[d.id]);
      if(changes.length)editOperation(draft,{featureId:f.id,values:Object.fromEntries(changes.map(d=>[d.key,values[d.id]]))});
    }
  }
  if(table.rows.length||table.rules.length)draft.metadata.configurations=JSON.stringify(table);
  else delete draft.metadata.configurations;
  validateCadDocument(draft);
  if(JSON.stringify(draft)===JSON.stringify(part))return {ok:true,changed:false};
  part.features=draft.features;
  part.stableReferences=draft.stableReferences;
  part.sketches=draft.sketches;
  part.dimensions=draft.dimensions;
  part.metadata=draft.metadata;
  return {ok:true,changed:true};
}
