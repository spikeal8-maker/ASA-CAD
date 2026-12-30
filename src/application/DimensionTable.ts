import type {CadCommand} from '../contracts/commands';
import type {CadPartDocument} from '../contracts/document';
import {dimensionTable,formulaRows,type FormulaEdit} from '../contracts/dimensionExpressions';
import {rebindProfileDimension} from './commands/ProfileReferences';

export function setDimensionTable(part:CadPartDocument,rows:FormulaEdit[],id:string,value:number){
  const table=dimensionTable(part,rows);
  if(table.get(id)!==value)throw Error('Значение не соответствует формуле. Откройте параметры заново.');
  const saved=rows.filter(r=>r.name||r.expression).map(({id,name,expression})=>({id,name,expression}));
  const text=JSON.stringify(saved);
  if(text.length>65536)throw Error('Таблица формул слишком большая');
  apply(part,table);
  if(saved.length)part.metadata.dimensionExpressions=text;
  else delete part.metadata.dimensionExpressions;
}

export function formulaDependents(part:CadPartDocument,cmd:CadCommand,ids:readonly string[]){
  if(cmd.id!=='part.dimension.setValue'&&cmd.id!=='feature.editParameter')return false;
  const rows=cmd.id==='part.dimension.setValue'&&cmd.payload.formulas||formulaRows(part);
  return rows.some(r=>ids.includes(r.id)&&(r.expression||r.value!==undefined));
}

// A dimension edit can also move an item on a face or a downstream blend.
// Capture only old scalar values, propagate them before either rebind step.
export function watchFormulas(part:CadPartDocument,cmd:CadCommand){
  if(part.metadata.dimensionExpressions===undefined||cmd.id!=='feature.editParameter'&&
    (cmd.id!=='part.dimension.setValue'||cmd.payload.formulas!==undefined))return;
  const old=part.dimensions.map(({id,value})=>({id,value}));
  return ()=>refreshFormulas(part,old);
}

export function refreshFormulas(part:CadPartDocument,before:{id:string;value:number}[]){
  const rows=formulaRows(part);
  if(!rows.length)return;
  const table=dimensionTable(part,rows);
  const old=new Map(before.map(d=>[String(d.id),d.value]));
  const expressions=new Set(rows.filter(r=>r.expression).map(r=>r.id));
  for(const d of part.dimensions){
    if(expressions.has(d.id)&&d.value!==old.get(d.id)&&d.value!==table.get(d.id))
      throw Error('Размер задан формулой. Измените её в панели «Параметры».');
  }
  apply(part,table);
}

function apply(part:CadPartDocument,table:Map<string,number>){
  for(const d of part.dimensions){
    const value=table.get(d.id);
    if(value===undefined||value===d.value)continue;
    rebindProfileDimension(part,d,value);
    d.value=value;
  }
}
