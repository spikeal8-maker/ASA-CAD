import type {CadPartDocument} from './document';
import type {CadFeatureId} from './ids';
import {objectsOf} from './objects';
import {operationFields} from './operationFields';
import {round} from './primitive';

export type Variant={name:string;values:Record<string,number>};
export type Rule={from:string;operator:'<'|'='|'>';threshold:number;to:string;value:number;enabled:boolean};
export type Table={rows:Variant[];rules:Rule[]};
export type Configure={table:Table;activate?:number};
export type Driver={id:string;name:string;value:number;key:string;feature?:CadFeatureId;item?:string;angle?:boolean};
const editable=['width','length','height'] as const;
const titles={width:'Ширина',length:'Длина',height:'Высота'};
export function drivers(part:Readonly<CadPartDocument>):Driver[]{
  const fields:Driver[]=[];
  for(const item of objectsOf(part)??[]){
    const p=item.shape;
    if(!p||item.locked||p.wrapLink)continue;
    for(const key of editable){
      if(round(p.kind)&&!p.independent&&(key==='length'||key==='height'&&['sphere','torus','dome'].includes(p.kind)))continue;
      fields.push({id:'s:'+item.id+':'+key,name:item.name+' · '+titles[key],item:item.id,key,value:p[key]});
    }
  }
  for(const f of part.features)for(const d of operationFields(f,part)){
    // Existing tables contain only independent length/angle columns. Do not
    // make a saved row require new history fields or numeric mode selectors.
    if(d.formula||d.unit||d.pattern||d.edge||d.dimension&&!d.circle||
      !d.value&&d.key==='backDistance'||f.type==='edit-faces'||
      d.circle&&(f.type==='revolve'||f.type==='cut-revolve'))continue;
    fields.push({id:'f:'+f.id+':'+d.key,name:f.name+' · '+d.name,
      feature:f.id,key:d.key,value:d.value,angle:d.angle});
  }
  return fields;
}
export function capture(fields:Driver[],name:string):Variant{
  return {name,values:Object.fromEntries(fields.map(d=>[d.id,d.value]))};
}
export function designTable(part:Readonly<CadPartDocument>):Table{
  const raw=part.metadata.configurations;
  if(typeof raw==='string')try{
    const table=JSON.parse(raw);
    validateTable(table);
    return table;
  }catch{return {rows:[],rules:[]};}
  return {rows:[],rules:[]};
}

export function validateTable(table:Table){
  if(!Array.isArray(table?.rows)||!Array.isArray(table.rules)||table.rows.length>32||table.rules.length>64)
    throw Error('В таблице доступно до 32 конфигураций и 64 правил');
  const names=new Set<string>();
  const check=(v:number)=>Number.isFinite(v)&&Math.abs(v)<=100000;
  const key=(id:string)=>typeof id==='string'&&/^[sf]:.{1,256}:.{1,256}$/.test(id);
  for(const row of table.rows){
    if(typeof row?.name!=='string'||!row.name.trim()||row.name.length>96||names.has(row.name.trim().toLowerCase()))
      throw Error('Названия конфигураций должны быть непустыми и уникальными');
    names.add(row.name.trim().toLowerCase());
    if(!row.values||typeof row.values!=='object'||Array.isArray(row.values)||
      Object.entries(row.values).some(([id,v])=>!key(id)||!check(v)))throw Error('Проверьте значения параметров конфигураций');
  }
  const sources=new Set(table.rules.filter(r=>r.enabled).map(r=>r.from));
  for(const r of table.rules){
    if(!key(r.from)||!key(r.to)||!check(r.threshold)||!check(r.value)||!['<','=','>'].includes(r.operator)||typeof r.enabled!=='boolean')
      throw Error('Заполните условие и результат правила');
    if(r.enabled&&sources.has(r.to))throw Error('Зависимый параметр нельзя использовать в условии другого правила');
  }
  if(JSON.stringify(table).length>131072)throw Error('Таблица слишком велика. Уменьшите число вариантов');
}

/** Independent if/then rules. A conflict is an invalid configuration,
 * never an implicit dependency on the visual row order. */
export function resolveRules(row:Variant,rules:Rule[]){
  const values={...row.values},driven=new Set<string>();
  for(const r of rules){
    if(!r.enabled)continue;
    const a=values[r.from],b=r.threshold;
    if(!Number.isFinite(a)||!Number.isFinite(values[r.to]))throw Error('Снимите размеры модели заново для этого правила');
    if(!(r.operator==='<'?a<b:r.operator==='>'?a>b:Math.abs(a-b)<1e-8))continue;
    if(driven.has(r.to)&&values[r.to]!==r.value)throw Error('Два условия задают разные значения одного параметра');
    values[r.to]=r.value;driven.add(r.to);
  }
  return {values,driven};
}
