import { useState } from 'react';

export const labels=['Угол слева спереди','Угол справа спереди','Угол справа сзади','Угол слева сзади','Изменить X','Изменить Y','Изменить высоту',
  'Поднять объект','Вращать X','Вращать Y','Вращать Z','Изменить X слева','Изменить Y спереди'];
export const unit=(k:number)=>k<4?'%':k<8?' мм':'°';
type Label={k:number;left:number;top:number;value:number};
export type Entry=Label&{anchor:number;peer?:Label};
interface Props{entry:Entry;apply(k:number,value:number,peer?:number):void;close():void}

/** A corner offers two independent edits. Tab switches axes without a rebuild.
 * Submit both together, keeping the opposite corner fixed in a single undo. */
export function HandleValue({entry,apply,close}:Props){
  const fields=entry.peer?[entry,entry.peer]:[entry];
  const [values,change]=useState(()=>fields.map(f=>String(+f.value.toFixed(6))));
  const numbers=values.map((v,i)=>v===String(+fields[i].value.toFixed(6))?fields[i].value:v.trim()?Number(v.replace(',','.')):NaN);
  const valid=numbers.map(n=>Number.isFinite(n)&&Math.abs(n)<=100000&&(entry.k>=7||n>=.01));
  return <form className="a3-field-inputs"
    onSubmit={e=>{e.preventDefault();if(valid.every(Boolean)){close();apply(entry.k,numbers[0],numbers[1]);}}}
    onPointerDown={e=>e.stopPropagation()}
    onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();}}}>
    {fields.map(({k,left,top},i)=><span className="a3-inline" style={{left,top}} key={k}>
      <input aria-label={labels[k]+' · значение'} inputMode="decimal" value={values[i]} aria-invalid={!valid[i]}
        autoFocus={i===0} onFocus={e=>e.target.select()} onChange={e=>change(values.map((v,j)=>i===j?e.target.value:v))}
        onKeyDown={e=>{
          if(e.key==='Enter'||e.key==='Tab'){
            e.preventDefault();
            const form=e.currentTarget.form!;
            if(e.key==='Tab'&&fields.length===2)form.querySelectorAll('input')[1-i].focus();
            else form.requestSubmit();
          }
        }}/>
    </span>)}
  </form>;
}

export function GripSymbol({k}:{k:number}){
  if(k<7||k>10)return null;
  if(k===7)return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 4.5 18Q12 22 19.5 18Z"/></svg>;
  return <>
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <g stroke="none" fill="currentColor">
        <path d="M5.8 20.2a11 11 0 0 0 20.4 0l-2.1-.85a8.73 8.73 0 0 1-16.2 0Z"/>
        <path d="M5 14 2.9 22.1 11 19.9ZM27 14l2.1 8.1-8.1-2.2Z"/>
      </g>
    </svg>
    <span aria-hidden="true">{'XYZ'[k-8]}</span>
  </>;
}
