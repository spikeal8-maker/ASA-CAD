import {GripSymbol,HandleValue,labels,type Entry} from './HandleValue';
import type {Motion} from './ObjectView';
import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import type { PerspectiveCamera } from 'three';
import { identity,apply,plus,minus,spin,type V3 } from '../../contracts/spatial';
import type { Objects } from './useObjects';
import {axisIndex,mapping,travel,targetSize,dialAt,type Pixel} from './GripMotion';
import {sizing,stretching} from './Stretch';
import {placeFrame} from './FrameLayout';
import {Protractor,type Rotation} from './Protractor';
import './frame.css';
import './measures.css';

export function frameBinding(){
  type Draw=(camera:PerspectiveCamera,pose:Motion)=>void;
  let camera:PerspectiveCamera|undefined,draw:Draw|undefined,pose:Motion=p=>p;
  return {sync(c:PerspectiveCamera,current:Motion){pose=current;camera=c;draw?.(c,pose);},
    set(fn?:Draw){draw=fn;if(camera)draw?.(camera,pose);}};
}
type Drag={pointer:number;k:number;start:Pixel;delta:ReturnType<typeof travel>;turn?:Rotation;
  moved:boolean;value:number;target:V3;anchor:number};
interface Props {o:Objects;frame:ReturnType<typeof frameBinding>;step:number}
export function SelectionFrame({o,frame,step}:Props){
  const [entry,enter]=useState<Entry>();
  const [dial,show]=useState<Rotation>();
  const root=useRef<HTMLDivElement>(null);
  const drag=useRef<Drag|undefined>(undefined);
  const view=useRef<PerspectiveCamera|undefined>(undefined);
  const s=sizing(o.chosen,o.exact);
  const ids=o.chosen.map(c=>c.id);
  const {size,center}=s;

  function reset(){
    const d=drag.current;
    drag.current=undefined;
    if(d?.moved)o.preview(ids);
    show(undefined);
    if(root.current){
      root.current.querySelector<HTMLOutputElement>('.a3-lift-value')!.hidden=true;
      delete root.current.dataset.sizing;
    }
  }
  useLayoutEffect(()=>{
    frame.set((camera,pose)=>{
      view.current=camera;
      if(root.current)placeFrame(root.current,camera,pose,s,drag.current?.target??size);
    });
    const stop=(e:KeyboardEvent)=>{if(e.key==='Escape'){reset();enter(undefined);}};
    window.addEventListener('keydown',stop);
    return ()=>{frame.set();window.removeEventListener('keydown',stop);};
  });
  useLayoutEffect(()=>{
    const el=root.current!;
    // Grips use pointer capture. Do not start a native touch fling on a quick turn.
    const handle=(e:TouchEvent)=>{
      if(e.cancelable&&e.target instanceof Element&&e.target.closest('[data-handle]'))e.preventDefault();
    };
    el.addEventListener('touchstart',handle,{passive:false});
    return ()=>{
      el.removeEventListener('touchstart',handle);
      if(drag.current?.moved)o.preview(ids);
    };
  },[]);
  function rotation(k:number,e:PointerEvent){
    if(!view.current||k<8||k>10)return;
    const b=root.current!.getBoundingClientRect();
    const dial=dialAt(k,s,mapping(view.current,b.width,b.height),b.width,b.height);
    return {dial,axis:k-8,angle:0,zero:dial.read([e.clientX-b.left,e.clientY-b.top]).angle};
  }
  function down(e:PointerEvent<HTMLButtonElement>,k:number){
    if(!e.isPrimary||e.button!==0||!view.current||drag.current)return;
    enter(undefined);
    const start:Pixel=[e.clientX,e.clientY];
    const turn=rotation(k,e);
    show(turn);
    const delta=travel(k,s,view.current,root.current!.getBoundingClientRect(),start);
    drag.current={pointer:e.pointerId,k,start,delta,turn,moved:false,value:0,target:size,anchor:k};
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e:PointerEvent<HTMLButtonElement>){
    const d=drag.current;
    if(!d||e.pointerId!==d.pointer)return;
    const {k,start,turn}=d,el=root.current!;
    const end:Pixel=[e.clientX,e.clientY];
    if(!d.moved&&Math.hypot(end[0]-start[0],end[1]-start[1])<(e.pointerType==='touch'?4:2))return;
    d.moved=true;
    if(turn){
      const b=el.getBoundingClientRect();
      const {angle,distance}=turn.dial.read([end[0]-b.left,end[1]-b.top]);
      if(distance<.08)return;
      const tick=e.shiftKey?15:!e.altKey&&distance>=.65&&distance<=.9?22.5:1;
      d.value=Math.round(((angle-turn.zero+540)%360-180)/tick)*tick;
      show({...turn,angle:d.value});
      const rot=spin(identity[turn.axis],d.value);
      o.preview(ids,t=>plus(center,apply(rot,minus(t,center))));
    }else if(k===7){
      const z=d.delta(end)[2];
      d.value=step?Math.round(z/step)*step:+z.toFixed(2);
      o.preview(ids,t=>plus(t,[0,0,d.value]));
      const hint=el.querySelector<HTMLOutputElement>('.a3-lift-value')!;
      hint.style.left=e.currentTarget.style.left;hint.style.top=e.currentTarget.style.top;
      hint.hidden=false;hint.value=d.value+' мм';
    }else{
      d.target=targetSize(s,k,d.delta(end),step,e.shiftKey,e.altKey);
      d.anchor=e.altKey?7:k;
      el.dataset.sizing=k<4?'xy':String(axisIndex(k)-4);
      o.preview(ids,stretching(s,d.anchor,d.target).move);
    }
  }
  function finish(e:PointerEvent<HTMLButtonElement>){
    const d=drag.current;
    if(!d||e.pointerId!==d.pointer)return;
    const up=e.type==='pointerup';
    if(up)move(e);
    reset();
    if(!up)return;
    if(!d.moved){edit(e.currentTarget,d.k);return;}
    if(d.k>=7&&d.k<=10)commit(d.k,d.value);
    else if(d.target.some((v,i)=>v!==size[i]))o.stretch(d.anchor,d.target);
  }
  function edit(target:HTMLButtonElement,k:number){
    const {clientWidth:w,clientHeight:h}=root.current!;
    const left=Math.min(w-90,Math.max(90,target.offsetLeft));
    const top=Math.min(h-24,Math.max(24,target.offsetTop+(target.hasAttribute('data-measure')?0:target.offsetTop<70?46:-46)));
    const axis=k<4?4:axisIndex(k);
    enter({k:axis,left,top,value:axis<7?size[axis-4]:0,anchor:k});
  }
  function commit(k:number,value:number){
    if(value===(k<7?size[k-4]:0))return;
    if(k<7){
      const target=[...size] as V3;
      target[k-4]=value;
      o.stretch(entry?.anchor??k,target);
    }else if(k===7)o.move({z:value});
    else o.rotate(k===8?value:0,k===9?value:0,k===10?value:0);
  }
  return <div ref={root} className="a3-frame">
    <svg><polyline/><polyline/><g className="a3-spans"><path/><path/><path/></g></svg>
    {labels.map((label,k)=><button key={k} aria-label={label} title={label} data-handle={k}
      className={k<4?'corner':k<7||k>10?'side':k===7?'lift':'turn'}
      onClick={e=>{if(e.detail===0)edit(e.currentTarget,k);}}
      onPointerEnter={e=>{if(!drag.current&&e.pointerType==='mouse')show(rotation(k,e));}}
      onPointerLeave={()=>{if(!drag.current)show(undefined);}}
      onPointerDown={e=>down(e,k)} onPointerMove={move} onPointerCancel={finish} onPointerUp={finish} onLostPointerCapture={finish}>
      <GripSymbol k={k}/>
    </button>)}
    {['Ширина X','Длина Y','Высота Z'].map((name,i)=><button key={name} data-measure={i}
      aria-label={name+' на поле'} title={name+', мм'} onClick={e=>edit(e.currentTarget,4+i)}/>)}
    <output className="a3-lift-value" hidden/>
    {dial&&<Protractor {...dial}/>}
    {entry&&<HandleValue key={entry.k} entry={entry} close={()=>enter(undefined)} apply={commit}/>}
  </div>;
}
