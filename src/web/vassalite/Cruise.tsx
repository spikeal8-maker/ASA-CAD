import {useLayoutEffect,useRef,useState,type PointerEvent} from 'react';
import {apply,cross,dot,minus,plus,spin,times,unit,type V3} from '../../contracts/spatial';
import type {Objects} from './useObjects';
import {mapping} from './GripMotion';
import type {frameBinding} from './SelectionFrame';
import {rigid} from './spatialItems';

/** Align the local bottom face to the target by the shortest rotation.
 * The ray excludes every selected solid, including children and holes. */
export function Cruise({o,frame}:{o:Objects;frame:ReturnType<typeof frameBinding>}){
  const [below,setBelow]=useState(false);
  const handle=useRef<HTMLButtonElement>(null);
  const drag=useRef<number|undefined>(undefined);
  const [miss,warn]=useState(false);
  const s=o.localFrame();
  useLayoutEffect(()=>{
    frame.set(cam=>{
      const b=handle.current!,r=b.parentElement!.getBoundingClientRect();
      const [x,y]=mapping(cam,r.width,r.height)(s.center);
      b.style.left=x+'px';b.style.top=y+'px';
    });
    return ()=>{frame.set();o.ghost();};
  },[frame,s,o.ghost]);
  function point(e:PointerEvent,commit=false){
    if(!e.isPrimary)return;
    const hit=o.destination(e.clientX,e.clientY);
    if(!hit){o.ghost();if(commit)warn(true);return;}
    warn(false);
    const normal=hit.axes[2],source=s.axes[2],axis=cross(source,normal);
    const sine=Math.hypot(...axis);
    const rotation=spin(sine>1e-8?unit(axis):s.axes[0],Math.atan2(sine,dot(source,normal))*180/Math.PI);
    const origin=below||e.shiftKey?minus(hit.origin,times(normal,s.size[2])):hit.origin;
    if(commit){
      o.ghost();
      o.arrange(o.chosen.map(c=>rigid(c,s.base,rotation,minus(origin,s.base))));
    }else{
      const pose=(p:V3)=>plus(origin,apply(rotation,minus(p,s.base)));
      o.ghost(new Map(o.chosen.map(c=>[c.id,pose])));
    }
  }
  function cancel(){drag.current=undefined;o.ghost();}
  return <>
    <div className="a3-cruise" onPointerDown={e=>{
      if(e.isPrimary&&e.button===0){drag.current=e.pointerId;e.currentTarget.setPointerCapture(e.pointerId);}
    }} onPointerMove={e=>point(e)} onPointerUp={e=>{
      if(drag.current===e.pointerId){drag.current=undefined;point(e,true);}
    }} onPointerCancel={cancel} onLostPointerCapture={cancel} onPointerLeave={()=>{if(!drag.current)o.ghost();}}>
      <button ref={handle} aria-label="Перенести на поверхность" title="Тяните на нужную грань"/>
    </div>
    <div className="a3-guide-tools">
      <span>{miss?'Нужна другая фигура':'Укажите грань'}</span>
      <button aria-pressed={below} onClick={()=>setBelow(!below)}>{below?'Под гранью':'На грани'}</button>
      <button aria-label="Закрыть инструмент" onClick={()=>o.tab('move')}>×</button>
    </div>
  </>;
}