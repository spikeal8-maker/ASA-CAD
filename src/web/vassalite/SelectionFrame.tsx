import { useLayoutEffect, useRef, type PointerEvent } from 'react';
import type { PerspectiveCamera } from 'three';
import { bounds, mid } from './arrange';
import { turned,round } from '../../contracts/primitive';
import { identity,orientation,apply,plus,type V3 } from '../../contracts/spatial';
import type { Objects } from './useObjects';
import './frame.css';

export function frameBinding(){
  let camera:PerspectiveCamera|undefined,draw:((c:PerspectiveCamera)=>void)|undefined;
  return {sync(c:PerspectiveCamera){camera=c;draw?.(c);},
    set(fn?:typeof draw){draw=fn;if(camera)draw?.(camera);}};
}
const labels=['Масштаб 1','Масштаб 2','Масштаб 3','Масштаб 4','Изменить X','Изменить Y','Изменить высоту',
  'Поднять объект','Вращать X','Вращать Y','Вращать Z'];
type Drag={k:number;x:number;y:number;dx:number;dy:number;value:number;unit:string};
interface Props {o:Objects;frame:ReturnType<typeof frameBinding>;step:number}
export function SelectionFrame({o,frame,step}:Props){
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
    frame.set(camera=>{
      const el=root.current;
      if(!el)return;
      const {width,height}=el.getBoundingClientRect();
      function xy(v:V3){
        const q=camera.position.clone().set(...v).project(camera);
        return [(1+q.x)*width*.5,(1-q.y)*height*.5];
      }
      const anchor=xy(base);
      const points=[[-1,-1,0],[1,-1,0],[1,1,0],[-1,1,0],[1,0,0],[0,1,0],[0,0,2]].map(v=>
        xy(plus(base,apply(axes,v.map((n,k)=>n*size[k]/2) as V3))));
      // At fit-to-sheet zoom keep the body selectable between the grips.
      const reach=width<600?35:26;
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
      const [outline,line]=Array.from(el.querySelectorAll('polyline'));
      outline.setAttribute('points',[...points.slice(0,4),points[0]].join(' '));
      line.setAttribute('points',[anchor,points[6]].join(' '));
      offsets.current=points.map(([x,y])=>[x-anchor[0],y-anchor[1]]);
      el.querySelectorAll('button').forEach((b,k)=>{
        const [x,y]=points[k];
        b.style.left=x+'px';b.style.top=y+'px';
        const crowded=k<7&&points.slice(0,k).some(([a,b])=>Math.hypot(x-a,y-b)<reach*.67);
        const hide=crowded||k>=4&&k<=6&&(!p||(k===5&&round(p.kind))||(k===6&&turned(p.kind)&&p.kind!=='cone')||
          Math.hypot(...offsets.current[k])<reach*.72);
        b.hidden=!!hide;
      });
    });
    return ()=>frame.set();
  });
  function down(e:PointerEvent<HTMLButtonElement>,k:number){
    if(!e.isPrimary||e.button!==0)return;
    const [dx,dy]=offsets.current[k];
    drag.current={k,dx,dy,x:e.clientX,y:e.clientY,value:0,unit:''};
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e:PointerEvent<HTMLButtonElement>){
    const d=drag.current;
    if(!d||!e.currentTarget.hasPointerCapture(e.pointerId))return;
    const {dx,dy,k}=d,x=e.clientX-d.x,y=e.clientY-d.y;
    const factor=(x*dx+y*dy)/Math.max(1,dx*dx+dy*dy);
    const snap=(n:number)=>step?Math.round(n/step)*step:+n.toFixed(2);
    d.value=k<4?Math.max(1,Math.round(100+factor*100)):k<7?Math.max(.1,snap(size[k-4]*(1+factor))):
      k===7?snap(-y*size[0]/Math.max(24,2*Math.hypot(...offsets.current[4]))):Math.round((x-y)/(e.shiftKey?15:1))*(e.shiftKey?15:1);
    d.unit=k<4?'%':k<8?' мм':'°';
    const hint=root.current!.querySelector('output')!;
    hint.style.left=e.currentTarget.style.left;hint.style.top=e.currentTarget.style.top;
    hint.hidden=false;hint.value=d.value+d.unit;
    e.currentTarget.style.transform='translate(calc(-50% + '+x+'px),calc(-50% + '+y+'px))';
  }
  function finish(e:PointerEvent<HTMLButtonElement>){
    const d=drag.current;
    drag.current=undefined;
    e.currentTarget.style.transform='';
    root.current!.querySelector('output')!.hidden=true;
    if(!d||!d.unit||e.type!=='pointerup')return;
    const {k,value}=d;
    if(k<4)o.resize(value/100);
    else if(k<7)o.dimension(k-4,value);
    else if(k===7)o.move({z:value});
    else o.rotate(k===8?value:0,k===9?value:0,k===10?value:0);
  }
  return <div ref={root} className="a3-frame">
    <svg><polyline/><polyline/></svg>
    {labels.map((label,k)=><button key={k} aria-label={label} title={label} data-handle={k}
      className={k<4?'corner':k<7?'side':k===7?'lift':'turn'}
      onPointerDown={e=>down(e,k)} onPointerMove={move} onPointerCancel={finish} onPointerUp={finish}>
      {k===7?'▲':k>7?'↶'+ 'XYZ'[k-8]:null}
    </button>)}
    <output hidden/>
  </div>;
}
