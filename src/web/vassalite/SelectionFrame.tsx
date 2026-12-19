import {GripSymbol,HandleValue,labels,axisIndex,unit,type Entry} from './HandleValue';
import type {Motion} from './ObjectView';
import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import type { PerspectiveCamera } from 'three';
import { bounds, mid } from './arrange';
import { turned,round } from '../../contracts/primitive';
import { identity,orientation,apply,plus,project,minus,times,spin,type V3 } from '../../contracts/spatial';
import type { Objects } from './useObjects';
import './frame.css';

export function frameBinding(){
  type Draw=(camera:PerspectiveCamera,pose:Motion)=>void;
  let camera:PerspectiveCamera|undefined,draw:Draw|undefined,pose:Motion=p=>p;
  return {sync(c:PerspectiveCamera,current:Motion){pose=current;camera=c;draw?.(c,pose);},
    set(fn?:Draw){draw=fn;if(camera)draw?.(camera,pose);}};
}
type Drag={k:number;x:number;y:number;dx:number;dy:number;value:number;unit:string};
interface Props {o:Objects;frame:ReturnType<typeof frameBinding>;step:number}
export function SelectionFrame({o,frame,step}:Props){
  const [entry,enter]=useState<Entry>();
  const root=useRef<HTMLDivElement>(null);
  const drag=useRef<Drag|undefined>(undefined);
  const offsets=useRef<number[][]>([]);
  const box=bounds(o.chosen,o.exact);
  const p=o.one?.shape;
  const base:V3=p?[p.x,p.y,o.one!.z!]:[mid(box.x),mid(box.y),box.z[0]];
  const axes=p?orientation(p):identity;
  const size:V3=p?[p.width,round(p.kind)?p.width:p.length,
    p.kind==='sphere'?p.width:p.kind==='torus'?p.wall:p.kind==='dome'?p.width/2:p.height]:
    [box.x[1]-box.x[0],box.y[1]-box.y[0],box.z[1]-box.z[0]];
  useLayoutEffect(()=>{
    frame.set((camera,pose)=>{
      const el=root.current;
      if(!el)return;
      const {width,height}=el.getBoundingClientRect();
      function xy(v:V3){
        const q=camera.position.clone().set(...pose(v)).project(camera);
        return [(1+q.x)*width*.5,(1-q.y)*height*.5];
      }
      const anchor=xy(base);
      const points=[[-1,-1,0],[1,-1,0],[1,1,0],[-1,1,0],[1,0,0],[0,1,0],[0,0,2]].map(v=>
        xy(plus(base,apply(axes,v.map((n,k)=>n*size[k]/2) as V3))));
      // At fit-to-sheet zoom keep the body selectable between the grips.
      const reach=width<600?34:26;
      const radius=Math.min(...points.slice(0,4).map(([x,y])=>Math.hypot(x-anchor[0],y-anchor[1])));
      const stretch=Math.max(1,Math.min(12,reach/Math.max(1,radius)));
      for(const pt of points.slice(0,6))for(let i=0;i<2;i++)pt[i]=anchor[i]+stretch*(pt[i]-anchor[i]);
      const top=points[6];
      const roof=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>
        xy(plus(base,apply(axes,[size[0]*x/2,size[1]*y/2,size[2]]))));
      const xs=points.map(q=>q[0]),ys=points.map(q=>q[1]);
      const left=Math.min(...xs),right=Math.max(...xs),low=Math.max(...ys),high=Math.min(...ys);
      points.push([top[0],Math.min(high,...roof.map(v=>v[1]))-reach],[left-reach,(low+high)/2],
        [right+reach,(low+high)/2],[(left+right)/2,low+reach]);
      points.push([2*anchor[0]-points[4][0],2*anchor[1]-points[4][1]],
        [2*anchor[0]-points[5][0],2*anchor[1]-points[5][1]]);
      const [outline,line]=Array.from(el.querySelectorAll('polyline'));
      outline.setAttribute('points',[...points.slice(0,4),points[0]].join(' '));
      line.setAttribute('points',[points[7],[top[0],points[7][1]+reach*.68]].join(' '));
      offsets.current=points.map(([x,y])=>[x-anchor[0],y-anchor[1]]);
      const visible:number[][]=[];
      el.querySelectorAll<HTMLButtonElement>('[data-handle]').forEach((b,k)=>{
        const [x,y]=points[k];
        b.style.left=x+'px';b.style.top=y+'px';
        const i=axisIndex(k);
        // A short landscape viewport still has room for a midpoint between two corners.
        // Trim only the invisible hit region there. Hidden grips must never reserve space.
        const gap=Math.min(...visible.map(([a,b])=>Math.hypot(x-a,y-b)));
        const middle=i===4||i===5;
        const crowded=i<7&&gap<(middle?Math.min(19,reach*.67):reach*.67);
        b.style.clipPath=middle&&gap<26?'circle(10px)':'';
        const hide=crowded||i>=4&&i<=6&&(!p||(i===5&&round(p.kind))||(i===6&&turned(p.kind)&&p.kind!=='cone')||
          Math.hypot(...offsets.current[k])<reach*.72);
        b.hidden=!!hide;
        if(!hide)visible.push(points[k]);
      });
    });
    return ()=>frame.set();
  });
  function down(e:PointerEvent<HTMLButtonElement>,k:number){
    if(!e.isPrimary||e.button!==0)return;
    enter(undefined);
    const [dx,dy]=offsets.current[k];
    drag.current={k:axisIndex(k),dx,dy,x:e.clientX,y:e.clientY,value:0,unit:''};
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e:PointerEvent<HTMLButtonElement>){
    const d=drag.current;
    if(!d||!e.currentTarget.hasPointerCapture(e.pointerId))return;
    const {dx,dy,k}=d,x=e.clientX-d.x,y=e.clientY-d.y;
    if(!d.unit&&Math.hypot(x,y)<3)return;
    const factor=(x*dx+y*dy)/Math.max(1,dx*dx+dy*dy);
    const snap=(n:number)=>step?Math.round(n/step)*step:+n.toFixed(2);
    d.value=k<4?Math.max(1,Math.round(100+factor*100)):k<7?Math.max(.1,snap(size[k-4]*(1+factor))):
      k===7?snap(-y*size[0]/Math.max(24,2*Math.hypot(...offsets.current[4]))):Math.round((x-y)/(e.shiftKey?15:1))*(e.shiftKey?15:1);
    d.unit=unit(k);
    const center:V3=[mid(box.x),mid(box.y),k<4?box.z[0]:mid(box.z)];
    const ids=o.chosen.map(c=>c.id);
    const v=d.value;
    if(k<4)o.preview(ids,t=>plus(center,times(minus(t,center),v/100)));
    else if(k<7&&p){
      const factor=v/size[k-4];
      const axesToScale=k===4&&round(p.kind)?(p.kind==='sphere'||p.kind==='dome'?[0,1,2]:[0,1]):[k-4];
      o.preview(ids,t=>{
        const local=project(axes,minus(t,base));
        for(const i of axesToScale)local[i]*=factor;
        return plus(base,apply(axes,local));
      });
    }else if(k===7)o.preview(ids,t=>plus(t,[0,0,v]));
    else {
      const rot=spin(identity[k-8],v);
      o.preview(ids,t=>plus(center,apply(rot,minus(t,center))));
    }
    const hint=root.current!.querySelector('output')!;
    hint.style.left=e.currentTarget.style.left;hint.style.top=e.currentTarget.style.top;
    hint.hidden=false;hint.value=d.value+d.unit;
  }
  function finish(e:PointerEvent<HTMLButtonElement>){
    const d=drag.current;
    drag.current=undefined;
    e.currentTarget.style.transform='';
    root.current!.querySelector('output')!.hidden=true;
    if(!d)return;
    if(d.unit)o.preview(o.chosen.map(c=>c.id));
    if(e.type!=='pointerup')return;
    if(!d.unit){edit(e.currentTarget,d.k);return;}
    commit(d.k,d.value);
  }
  function edit(target:HTMLButtonElement,k:number){
    const {clientWidth:w,clientHeight:h}=root.current!;
    const left=Math.min(w-90,Math.max(90,target.offsetLeft));
    const top=Math.min(h-24,Math.max(24,target.offsetTop+(target.offsetTop<70?48:-46)));
    enter({k,left,top,value:k<4?100:k<7?size[k-4]:0});
  }
  function commit(k:number,value:number){
    if(value===(k<4?100:k<7?size[k-4]:0))return;
    if(k<4)o.resize(value/100);
    else if(k<7)o.dimension(k-4,value);
    else if(k===7)o.move({z:value});
    else o.rotate(k===8?value:0,k===9?value:0,k===10?value:0);
  }
  return <div ref={root} className="a3-frame">
    <svg><polyline/><polyline/></svg>
    {labels.map((label,k)=><button key={k} aria-label={label} title={label} data-handle={k}
      className={k<4?'corner':k<7||k>10?'side':k===7?'lift':'turn'}
      onClick={e=>{if(e.detail===0)edit(e.currentTarget,axisIndex(k));}}
      onPointerDown={e=>down(e,k)} onPointerMove={move} onPointerCancel={finish} onPointerUp={finish} onLostPointerCapture={finish}>
      <GripSymbol k={k}/>
    </button>)}
    <output hidden/>
    {entry&&<HandleValue key={entry.k} entry={entry} close={()=>enter(undefined)} apply={commit}/>}
  </div>;
}
