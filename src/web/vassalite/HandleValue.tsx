import { useState } from 'react';

export const labels=['Угол слева спереди','Угол справа спереди','Угол справа сзади','Угол слева сзади','Изменить X','Изменить Y','Изменить высоту',
  'Поднять объект','Вращать X','Вращать Y','Вращать Z','Изменить X слева','Изменить Y спереди'];
export const unit=(k:number)=>k<4?'%':k<8?' мм':'°';
export type Entry={anchor:number;k:number;value:number;left:number;top:number};
interface Props{entry:Entry;apply(k:number,value:number):void;close():void}

export function HandleValue({entry,apply,close}:Props){
  const [value,change]=useState(String(+entry.value.toFixed(3)));
  const k=entry.k;
  const number=value.trim()?Number(value.replace(',','.')):NaN;
  const ok=Number.isFinite(number)&&Math.abs(number)<=100000&&(k>=7||number>=.01);
  return <form className="a3-inline" style={{left:entry.left,top:entry.top}}
    onSubmit={e=>{e.preventDefault();if(ok){close();apply(k,number);}}} onPointerDown={e=>e.stopPropagation()}
    onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();}}}>
    <label>{k===7?'ΔZ':k<4?'×':'XYZ'[(k<7?k-4:k-8)]}
      <input aria-label={labels[k]+' · значение'} inputMode="decimal" onPointerDown={e=>e.stopPropagation()} value={value}
        autoFocus onFocus={e=>e.target.select()} onChange={e=>change(e.target.value)}/>{unit(k)}
    </label>
    <button type="submit" aria-label="Применить значение" disabled={!ok}>✓</button>
    <button type="button" aria-label="Закрыть ввод" onClick={close}>×</button>
  </form>;
}

export function GripSymbol({k}:{k:number}){
  if(k<7||k>10)return null;
  return <svg viewBox="0 0 24 24" aria-hidden="true">
    {k===7?<path d="M12 3 4.5 18Q12 22 19.5 18Z"/>:
      <g transform={'rotate('+[58,-58,0][k-8]+' 12 12)'}>
        <path d="M3 12 8 6v3q4-1.6 8 0V6l5 6-7 3 1-3q-3-1.3-6 0l1 3Z"/>
      </g>}
  </svg>;
}
