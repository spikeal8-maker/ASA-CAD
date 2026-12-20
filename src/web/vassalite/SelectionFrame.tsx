import {GripSymbol,HandleValue,labels,type Entry} from './HandleValue';
import type {Motion} from './ObjectView';
import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import type { PerspectiveCamera } from 'three';
import { apply,plus,minus,spin,times,type V3 } from '../../contracts/spatial';
import type { Objects } from './useObjects';
import {axisIndex,mapping,travel,targetSize,dialAt,type Pixel} from './GripMotion';
import {planeBounds,stretching,type Sizing} from './Stretch';
import {placeFrame} from './FrameLayout';
import {Protractor,type Rotation} from './Protractor';
import './frame.css';
import './measures.css';

export function frameBinding(){
  type Draw=(camera:PerspectiveCamera,pose:Motion)=>void;
  let camera:PerspectiveCamera|undefined,draw:Draw|undefined,pose:Motion=p=>p;
  return {sync(c:PerspectiveCamera,current:Motion){pose=current;camera=c;draw?.(c,pose);},
    refresh(){if(camera)draw?.(camera,pose);},
    set(fn?:Draw){draw=fn;if(camera)draw?.(camera,pose);}};
}
type Drag={pointer:number;k:number;start:Pixel;delta:ReturnType<typeof travel>;turn?:Rotation;bounds?:Sizing;
  moved:boolean;duplicate:boolean;value:number;target:V3;anchor:number};
interface Props {o:Objects;frame:ReturnType<typeof frameBinding>;step:number}
export function SelectionFrame({o,frame,step}:Props){
  const [entry,enter]=useState<Entry>();
  const [active,highlight]=useState(-1);
  const pinned=useRef(-1);
  const [dial,show]=useState<Rotation>();
  const root=useRef<HTMLDivElement>(null);
  const drag=useRef<Drag|undefined>(undefined);
  const view=useRef<PerspectiveCamera|undefined>(undefined);
  const s=o.selection!;
  const ids=o.chosen.map(c=>c.id);
  const {size,center}=s;

  function reset(keepPose=false){
    const d=drag.current;
    drag.current=undefined;
    if(d?.duplicate)o.ghost();
    if(d?.moved&&!keepPose)o.preview(ids);
    show(undefined);pinned.current=-1;highlight(-1);
    if(root.current){
      root.current.querySelector<HTMLOutputElement>('.a3-lift-value')!.hidden=true;
      delete root.current.dataset.sizing;
      delete root.current.dataset.turning;
    }
  }
  useLayoutEffect(()=>{
    frame.set((camera,pose)=>{
      view.current=camera;
      if(!root.current)return;
      const live=drag.current?.bounds;
      if(live)placeFrame(root.current,camera,p=>p,live,live.size,active);
      else placeFrame(root.current,camera,pose,s,drag.current?.target??size,active);
    });
    const stop=(e:KeyboardEvent)=>{if(e.key==='Escape'){reset();enter(undefined);}};
    window.addEventListener('keydown',stop);
    return ()=>{frame.set();window.removeEventListener('keydown',stop);};
  });
  useLayoutEffect(()=>{
    const card=root.current?.parentElement?.querySelector('.a3-info');
    if(!card)return;
    const observer=new ResizeObserver(frame.refresh);
    observer.observe(card);
    return ()=>observer.disconnect();
  },[frame,o.panel]);
  useLayoutEffect(()=>{
    const el=root.current!;
    // Grips use pointer capture. Do not start a native touch fling on a quick turn.
    const handle=(e:TouchEvent)=>{
      if(e.cancelable&&e.target instanceof Element&&e.target.closest('[data-handle]'))e.preventDefault();
    };
    const outside=(e:globalThis.PointerEvent)=>{
      if(e.target instanceof Element&&e.target.closest('canvas,nav')&&!drag.current){reset();enter(undefined);}
    };
    const parent=el.parentElement;
    const clear=()=>{if(!drag.current){reset();enter(undefined);}};
    parent?.addEventListener('wheel',clear,true);
    parent?.addEventListener('pointerdown',outside,true);
    el.addEventListener('touchstart',handle,{passive:false});
    return ()=>{
      parent?.removeEventListener('pointerdown',outside,true);
      parent?.removeEventListener('wheel',clear,true);
      el.removeEventListener('touchstart',handle);
      if(drag.current?.duplicate)o.ghost();
      if(drag.current?.moved)o.preview(ids);
    };
  },[]);
  function rotation(k:number,e:PointerEvent<HTMLButtonElement>){
    if(!view.current||k<8||k>10)return;
    const b=root.current!.getBoundingClientRect();
    const dial=dialAt(k,s,mapping(view.current,b.width,b.height),b.width,b.height,o.workAxes);
    const rect=e.currentTarget.getBoundingClientRect();
    const grab:Pixel=[rect.left+rect.width/2-b.left,rect.top+rect.height/2-b.top];
    return {dial,axis:k-8,angle:0,grab,zero:dial.read(grab).angle};
  }
  function down(e:PointerEvent<HTMLButtonElement>,k:number){
    if(!e.isPrimary||e.button!==0||!view.current||drag.current)return;
    enter(undefined);
    const start:Pixel=[e.clientX,e.clientY];
    const turn=rotation(k,e);
    show(turn);highlight(k);pinned.current=k;
    const delta=travel(k,s,view.current,root.current!.getBoundingClientRect(),start,o.workAxes);
    drag.current={pointer:e.pointerId,k,start,delta,turn,moved:false,duplicate:false,value:0,target:size,anchor:k};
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
      const {angle,distance}=turn.dial.read([turn.grab[0]+end[0]-start[0],turn.grab[1]+end[1]-start[1]]);
      if(distance<.08)return;
      el.dataset.turning=String(turn.axis);
      if(d.duplicate!==e.altKey){
        d.duplicate=e.altKey;
        o.ghost(d.duplicate?new Map(ids.map(id=>[id,(p:V3)=>p])):undefined);
      }
      const tick=e.shiftKey?45:distance<=.83?22.5:1;
      const next=Math.round(((angle-turn.zero+540)%360-180)/tick)*tick;
      if(next===d.value&&!e.altKey)return;
      d.value=next;
      show({...turn,angle:d.value});
      const rot=spin(o.workAxes[turn.axis],d.value);
      d.bounds=planeBounds(o.chosen,o.meshes,o.workAxes,{rotation:rot,center});
      o.preview(ids,t=>plus(center,apply(rot,minus(t,center))));
    }else if(k===7){
      const z=d.delta(end)[2];
      d.value=step?Math.round(z/step)*step:+z.toFixed(2);
      o.preview(ids,t=>plus(t,times(o.workAxes[2],d.value)));
      const hint=el.querySelector<HTMLOutputElement>('.a3-lift-value')!;
      hint.style.left=e.currentTarget.style.left;hint.style.top=e.currentTarget.style.top;
      hint.hidden=false;hint.value=d.value+' мм';
    }else{
      d.target=targetSize(s,k,d.delta(end),step,e.shiftKey,e.altKey);
      if(o.cylinder)d.target=o.cylinder.dimensions(size,d.target);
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
    reset(up&&!!d.turn&&!!d.value);
    if(!up)return;
    if(!d.moved){
      pinned.current=d.k;highlight(d.k);
      if(d.turn)show(d.turn);
      if(d.k===7)edit(e.currentTarget,7);
      return;
    }
    if(d.duplicate&&d.turn){
      o.rotate(d.k===8?d.value:0,d.k===9?d.value:0,d.k===10?d.value:0,true);
    }else if(d.k>=7&&d.k<=10)commit(d.k,d.value);
    else if(d.target.some((v,i)=>v!==size[i]))o.stretch(d.anchor,d.target);
  }
  function edit(target:HTMLButtonElement,k:number){
    const {clientWidth:w,clientHeight:h}=root.current!;
    const label=(el:HTMLButtonElement,i:number)=>({k:i,left:Math.min(w-42,Math.max(42,el.offsetLeft)),
      top:Math.min(h-18,Math.max(18,el.offsetTop)),value:i<7?size[i-4]:0});
    const first=label(target,k);
    pinned.current=active;
    const peer=active>=0&&active<4&&k<6?
      label(root.current!.querySelectorAll<HTMLButtonElement>('button[data-measure]')[5-k],9-k):undefined;
    if(peer&&Math.abs(first.left-peer.left)<76&&Math.abs(first.top-peer.top)<39)
      peer.top=first.top<h/2?first.top+40:first.top-40;
    enter({...first,peer,anchor:active<0?k:active});
  }
  function commit(k:number,value:number,peer?:number){
    reset();
    if(value===(k<7?size[k-4]:0)&&peer===undefined)return;
    if(k<7){
      const target=[...size] as V3;
      target[k-4]=value;
      if(peer!==undefined)target[5-k]=peer;
      if(target.some((v,i)=>Math.abs(v-size[i])>1e-6))o.stretch(entry?.anchor??k,o.cylinder?.dimensions(size,target)??target);
    }else if(k===7){
      const [x,y,z]=times(o.workAxes[2],value);o.move({x,y,z});
    }
    else o.rotate(k===8?value:0,k===9?value:0,k===10?value:0);
  }
  return <div ref={root} className="a3-frame" data-active={active}>
    <svg><polyline/><polyline/><g className="a3-spans">{[0,1,2].map(i=><g key={i}><path/><path/></g>)}</g></svg>
    {labels.map((label,k)=><button key={k} aria-label={label} title={k>=8&&k<=10?undefined:label} data-handle={k}
      className={k<4?'corner':k<7||k>10?'side':k===7?'lift':'turn'}
      data-lit={active===k}
      onClick={e=>{if(e.detail===0){
        if(k>=7&&k<=10)edit(e.currentTarget,k);
        else{show(undefined);enter(undefined);pinned.current=k;highlight(k);}
      }}}
      onPointerEnter={e=>{
        if(drag.current||entry||e.pointerType!=='mouse')return;
        if(pinned.current>=0){if(k<8||k>10||pinned.current<8||pinned.current>10||pinned.current===k)return;pinned.current=-1;}
        highlight(k);show(rotation(k,e));
      }}
      onPointerLeave={()=>{if(!drag.current&&pinned.current<0&&!entry){highlight(-1);show(undefined);}}}
      onPointerDown={e=>down(e,k)} onPointerMove={move} onPointerCancel={finish} onPointerUp={finish} onLostPointerCapture={finish}>
      <GripSymbol k={k}/>
    </button>)}
    {['Ширина X','Длина Y','Высота Z'].map((name,i)=><button key={name} data-measure={i}
      aria-label={name+' на поле'} title={name+', мм'} onClick={e=>edit(e.currentTarget,4+i)}/>)}
    <output className="a3-lift-value" hidden/>
    {dial&&<Protractor {...dial} open={button=>edit(button,dial.axis+8)}/>}
    {entry&&<HandleValue key={entry.k} entry={entry} close={()=>enter(undefined)} apply={commit}/>}
  </div>;
}
