import {useMemo,useState} from 'react';
import {dot,times,type Frame} from '../../contracts/spatial';
import {support} from './PlaneContact';
import type {Objects} from './useObjects';

export function Coordinates({o,datum,close}:{o:Objects;datum:Frame;close():void}){
  const [center,toggle]=useState(false);
  const position=useMemo(()=>datum.axes.map(axis=>{
    const low=Math.min(...o.chosen.map(item=>support(item,axis,o.meshes)));
    const high=-Math.min(...o.chosen.map(item=>support(item,times(axis,-1),o.meshes)));
    return (center?(low+high)/2:low)-dot(datum.origin,axis);
  }),[o.chosen,o.meshes,datum,center]);
  return <div className="a3-datum" role="group" aria-label="Положение от линейки">
    <button aria-pressed={center} onClick={()=>toggle(!center)}>{center?'Центр':'Край'}</button>
    {!o.chosen.length?<span>Выберите фигуру</span>:
      position.map((value,i)=><label key={i+':'+value}>{'XYZ'[i]}
        <input type="text" inputMode="decimal" disabled={!o.allowed} aria-label={'От линейки · '+'XYZ'[i]}
          defaultValue={+value.toFixed(3)} onFocus={e=>e.target.select()}
          onKeyDown={e=>{
            if(e.key==='Escape')e.currentTarget.value=String(+value.toFixed(3));
            if(e.key==='Enter'||e.key==='Escape')e.currentTarget.blur();
          }}
          onBlur={e=>{
            const input=e.target;
            const n=input.value.trim()?Number(input.value.replace(',','.')):NaN;
            input.value=String(+value.toFixed(3));
            if(!Number.isFinite(n)||Math.abs(n)>1e5||n===+value.toFixed(3))return;
            const [x,y,z]=times(datum.axes[i],n-value);
            o.move({x,y,z});
          }}/>
      </label>)}
    <button aria-label="Убрать линейку" title="Убрать линейку" onClick={close}>×</button>
  </div>;
}