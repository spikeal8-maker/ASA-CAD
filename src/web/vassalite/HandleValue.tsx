import { useState } from 'react';

export const labels=['Угол слева спереди','Угол справа спереди','Угол справа сзади','Угол слева сзади','Изменить X','Изменить Y','Изменить высоту',
  'Поднять объект','Вращать X','Вращать Y','Вращать Z','Изменить X слева','Изменить Y спереди'];
export const unit=(k:number)=>k<4?'%':k<8?' мм':'°';
export type Entry={anchor:number;k:number;value:number;left:number;top:number};
interface Props{entry:Entry;apply(k:number,value:number):void;close():void}

export function HandleValue({entry,apply,close}:Props){
  const [value,change]=useState(String(+entry.value.toFixed(4)));
  const k=entry.k;
  const number=value.trim()?Number(value.replace(',','.')):NaN;
  const ok=Number.isFinite(number)&&Math.abs(number)<=100000&&(k>=7||number>=.01);
  return <form className="a3-inline" style={{left:entry.left,top:entry.top}}
    onSubmit={e=>{e.preventDefault();if(ok){close();apply(k,number);}}} onPointerDown={e=>e.stopPropagation()}
    onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();}}}>
    <input aria-label={labels[k]+' · значение'} inputMode="decimal" value={value} aria-invalid={!ok}
      autoFocus onFocus={e=>e.target.select()} onChange={e=>change(e.target.value)}
      onKeyDown={e=>{if(e.key==='Tab'&&ok){e.preventDefault();apply(k,number);close();}}}/>
  </form>;
}

export function GripSymbol({k}:{k:number}){
  if(k<7||k>10)return null;
  return <svg viewBox="0 0 24 24" aria-hidden="true">
    {k===7?<path d="M12 3 4.5 18Q12 22 19.5 18Z"/>:
      <g stroke="currentColor" strokeLinejoin="round">
        <path d="M4 10.5a9.2 9.2 0 0 0 16 0" strokeWidth="1.8" strokeLinecap="round" fill="none"/>
        <path d="M2.6 6.8 1 12.7 7.1 11.1Z M21.4 6.8 23 12.7 16.9 11.1Z" strokeWidth=".45"/>
      </g>}
  </svg>;
}
