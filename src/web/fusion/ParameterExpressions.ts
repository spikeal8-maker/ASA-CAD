import type {CadPartDocument} from '../../contracts/document';
import {dimensionTable,formulaRows,type FormulaEdit} from '../../contracts/dimensionExpressions';
import {formatParameterInput,parameterValueError,parseParameterInput,type FusionParameterRow} from './FusionParametersModel';

type Inputs=Record<string,string>;
export function parameterDraft(part:Readonly<CadPartDocument>,rows:FusionParameterRow[],drafts:Inputs,names:Inputs){
  let error='';
  let saved:FormulaEdit[]=[];
  try{saved=formulaRows(part);}catch(e){error=String(e);}
  const byId=new Map(saved.map(r=>[r.id,r]));
  const edits:FormulaEdit[]=[];
  const rowStates=rows.map(row=>{
    const id=row.dimensionId,source=byId.get(id);
    const original=source?.expression||formatParameterInput(row.value);
    const text=drafts[id]??original;
    const name=names[id]??source?.name??'';
    const numeric=parseParameterInput(text);
    const expression=drafts[id]===undefined?source?.expression??'':
      Number.isFinite(numeric)||!text.trim()?'':text.trim();
    const parsed=drafts[id]===undefined?row.value:numeric;
    const dirty=text!==original||name!==(source?.name??'');
    if(name||expression||dirty||source)
      edits.push({id,name:name.trim(),expression,...(!expression&&{value:parsed})});
    return {row,text,name,expression,parsed,error:expression?null:parameterValueError(row.type,parsed),dirty};
  });
  const formulas=saved.length||edits.some(r=>r.name||r.expression)?edits:undefined;
  if(formulas&&!error){
    try{
      dimensionTable(part,saved);
      const table=dimensionTable(part,formulas);
      for(const state of rowStates){
        const value=table.get(state.row.dimensionId);
        if(value!==undefined){
          state.parsed=value;
          state.error=parameterValueError(state.row.type,value);
        }
      }
    }catch(e){error=e instanceof Error?e.message:String(e);}
  }
  if(error)for(const state of rowStates)if(state.dirty)state.error=error;
  return {rowStates,formulas,error};
}
