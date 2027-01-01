import type {OperationField} from '../../contracts/operationFields';

function unit(field:OperationField,units:string){
  return field.options?'':field.unit==='ratio'?'мм/мм':field.unit==='count'?'шт.':
    field.angle?'°':units==='mm'?'мм':units;
}

export function fieldText(field:OperationField,units:string){
  const format=field.options?.find(o=>o.value===field.value)?.label??
    field.value.toLocaleString('ru-RU',{maximumFractionDigits:5})+' '+unit(field,units);
  return field.name+' '+format;
}

export function FieldGroup({fields,units}:{fields:OperationField[];units:string}){
  return <>{fields.map((f,i)=>{
    const choice={name:f.key,'aria-label':f.name,defaultValue:f.value};
    return <div key={f.key} className="op-cell">
      {f.group&&fields[i-1]?.group!==f.group&&<strong>{f.group}</strong>}
      <label><span>{f.name}</span>
        {f.options?<select {...choice}>{f.options.map(o=>
          <option value={o.value} key={o.value}>{o.label}</option>)}</select>:
          <input {...choice} type="number" step={f.unit==='count'?1:'any'}
            min={f.min} max={f.max} readOnly={!!f.formula} required/>}
        {!f.options&&<small>{unit(f,units)}</small>}
      </label>
      {f.formula&&<small className="op-equation">ƒ = {f.formula}</small>}
    </div>;
  })}</>;
}
