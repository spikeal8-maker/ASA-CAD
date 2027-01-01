import type {CadPartDocument} from '../../contracts/document';
import {dimensionTable,formulaRows} from '../../contracts/dimensionExpressions';
import type {OperationField} from '../../contracts/operationFields';

/** Evaluate the same expression graph as the command on transient form values.
 * Circle inputs show a diameter even when driven by a radius in the sketch. */
export function derivedValues(part:Readonly<CadPartDocument>,fields:readonly OperationField[],read:(key:string)=>number){
  const dimensions=new Map(part.dimensions.map(d=>[d.id,d]));
  const factor=(f:OperationField)=>f.circle&&f.dimension&&dimensions.get(f.dimension)?.type==='radius'?2:1;
  const inputs=new Map(fields.filter(f=>f.dimension&&!f.formula).map(f=>[String(f.dimension),f]));
  const rows=formulaRows(part).map(row=>{
    const f=inputs.get(row.id);
    return f?{...row,value:read(f.key)/factor(f)}:row;
  });
  const result=dimensionTable(part,rows);
  const values=new Map<string,number>();
  for(const field of fields){
    if(!field.formula||!field.dimension)continue;
    const value=result.get(field.dimension);
    if(value!==undefined)values.set(field.key,value*factor(field));
  }
  return values;
}

export function updateDerivedValues(part:Readonly<CadPartDocument>,fields:readonly OperationField[],form:HTMLFormElement){
  if(!fields.some(f=>f.formula))return;
  const input=(key:string)=>form.elements.namedItem(key) as HTMLInputElement|null;
  let values:Map<string,number>|undefined;
  try{values=derivedValues(part,fields,key=>input(key)?.valueAsNumber??NaN);}
  catch{/* An unfinished number is not a valid preview; clear its dependants. */}
  for(const f of fields){
    if(!f.formula)continue;
    const control=input(f.key);
    if(control?.readOnly)control.value=String(values?.get(f.key)??'');
  }
}
