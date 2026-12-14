import { useLayoutEffect, useMemo, forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { type DraftEntity, type Point } from '../../../contracts/drafting';
import type { Fields } from './ViewControls';
import { pickTarget } from './pickTarget';
import { Grips, reshape } from './GripEdit';
import { delta, fmt, snapPoint } from './geometry';
import type { DraftController } from './useDraftCommands';
import { DraftInk } from './DraftInk';
import { paperSize, SheetFrame } from './SheetFrame';
import { fragmentBounds, outputSheet } from './export';

import { usePinch } from './usePinch';
export interface DraftView { zoom(by:number):void; fit():void; output(print:boolean|'preview'):void }
export type ViewSettings = { grid:boolean; snap:boolean; ortho:boolean; step:number };
interface Props { fields:React.RefObject<Fields>; editStamp(key:string):void; c:DraftController; settings:ViewSettings; title:string; position:(p:Point, label:string)=>void }
type Drag = { x:number; y:number; start:Point; entity?:DraftEntity; grip?:number; moved?:boolean; pan:boolean };
const initial = { zoom:1, x:0, y:0 };

export const DraftCanvas = forwardRef<DraftView,Props>(function DraftCanvas({fields,editStamp,c,settings,title,position},ref) {
  const svg=useRef<SVGSVGElement>(null), drag=useRef<Drag>(), space=useRef(false);
  const [size,resize]=useState({w:0,h:0}), [view,setView]=useState(initial);
  // A command can wrap the toolbar. Match the first painted frame to the
  // new canvas before allowing another pointer sample.
  useLayoutEffect(()=>{
    const {width:w,height:h}=svg.current!.getBoundingClientRect();
    resize(prev=>prev.w===w&&prev.h===h?prev:{w,h});
  },[c.mode,c.auto,c.sheet?.id,c.panel,!!c.points.length]);
  const pinch=usePinch(setView);
  const [cursor,hover]=useState<Point>(), [snap,mark]=useState(''), [move,ghost]=useState<DraftEntity>();
  const {width:w,height:h,scale:s} = paperSize(c.sheet);
  const unit = 1/s, fit = Math.max(.02,Math.min((size.w-36)/w,(size.h-36)/h));
  useEffect(()=>fields.current?.scale(view.zoom),[fields,view.zoom]);
  const k = fit*view.zoom, px=1/(k*s);
  const x = (size.w-w*k)/2+view.x, y = (size.h-h*k)/2+view.y;
  useEffect(()=>{
    const node=svg.current!;
    const obs=new ResizeObserver(([entry])=>resize({w:entry.contentRect.width,h:entry.contentRect.height}));
    obs.observe(node);
    const down=(e:KeyboardEvent)=>{if(e.code==='Space' && !(e.target as HTMLElement)?.matches?.('input,textarea,button,select')) space.current=true;};
    const up=()=>{space.current=false;};
    window.addEventListener('keydown',down); window.addEventListener('keyup',up); window.addEventListener('blur',up);
    return ()=>{obs.disconnect(); window.removeEventListener('keydown',down);window.removeEventListener('keyup',up);window.removeEventListener('blur',up);};
  },[]);
  useEffect(()=>{setView(initial);hover(undefined);},[c.sheet?.id,w,h,s]);
  useEffect(()=>{hover(undefined);ghost(undefined);drag.current=undefined;},[c.mode,c.sheet?.id]);
  function zoom(by:number, cx=0,cy=0) {
    setView(prev=>{
      const z=Math.max(.08,Math.min(80,prev.zoom*by));
      return {zoom:z,x:cx+(prev.x-cx)*z/prev.zoom,y:cy+(prev.y-cy)*z/prev.zoom};
    });
    hover(undefined);
  }
  const frameInitial=useRef(!c.sheet&&c.list.length>0);
  useEffect(()=>{
    if(frameInitial.current&&size.w>52&&size.h>52){frameInitial.current=false;fitAll();}
  },[size.w,size.h]);
  function fitAll(){
      if(c.sheet || !svg.current || !c.list.length) return setView(initial);
      const b=fragmentBounds(svg.current);
      if(!b) return setView(initial);
      const f=Math.min((size.w-52)/Math.max(10,b.width),(size.h-52)/Math.max(10,b.height));
      setView({zoom:f/fit,x:(w/2-b.x-b.width/2)*f,y:(h/2-b.y-b.height/2)*f});
  }
  useImperativeHandle(ref,()=>({
    zoom, fit:fitAll,
    output(print){outputSheet(svg.current!,title,print,!c.sheet);},
  }));
  useEffect(()=>{
    const el=svg.current!;
    function wheel(event:WheelEvent) {
      event.preventDefault();
      const r=el.getBoundingClientRect();
      zoom(Math.exp(-Math.max(-200,Math.min(200,event.deltaY))*.0018),event.clientX-r.left-r.width/2,event.clientY-r.top-r.height/2);
    }
    el.addEventListener('wheel',wheel,{passive:false});
    return ()=>el.removeEventListener('wheel',wheel);
  },[]);
  function point(e:React.PointerEvent<SVGSVGElement>) {
    const box=e.currentTarget.getBoundingClientRect();
    const p:Point=[(e.clientX-box.left-x)*px,(y+h*k-e.clientY+box.top)*px];
    const free=c.targetStep||['select','extend','trim','split','offset','centerMark','hatch'].includes(c.mode);
    if (c.mode==='polyline' && c.points.length>=3 && !e.altKey && settings.snap
      && Math.hypot(...delta(c.points[0],p))<8*px) return {point:c.points[0],label:'Замыкание'};
    const ortho=!c.arcStep&&['line','polyline','axis'].includes(c.mode) && (settings.ortho||e.shiftKey);
    return free || e.altKey ? {point:p,label:''} : snapPoint(p,c.list,
      8*px,settings.snap && settings.grid ? settings.step : 0,settings.snap,c.points.at(-1),ortho);
  }
  const preview=move ?? c.preview(cursor);
  const grid=settings.step*s, stride = grid*k<4 ? grid*Math.ceil(4/(grid*k)) : grid;
  const left=-x/k,top=-y/k;
  const area=c.sheet ? {x:0,y:0,width:w,height:h} : {x:left,y:top,width:size.w/k,height:size.h/k};
  const transform=`translate(0 ${h}) scale(${s} ${-s})`;
  const frame=useMemo(()=>c.sheet && <SheetFrame sheet={c.sheet} index={c.sheets.indexOf(c.sheet)} count={c.sheets.length}/>,[c.sheet,c.sheets]);
  const objects=useMemo(()=>c.list.map(e=><g key={e.id} data-entity={e.id} data-type={e.type}
    data-auxiliary={e.style==='auxiliary'?true:undefined} data-selected={e.id===c.selected?.id||c.refs.some(ref=>ref.id===e.id)||undefined}>
    <DraftInk value={e} list={c.list} u={unit}/>
  </g>),[c.list,c.selected,c.refs,unit]);
  const hits=useMemo(()=>c.list.map(e=><g data-hit={e.id} key={e.id}><DraftInk value={e} list={c.list} u={unit}/></g>),[c.list,unit]);
  return <svg ref={svg} className="kd-canvas" aria-label={c.sheet?'Поле чертежа':'Поле фрагмента'}
    data-mode={c.mode} data-width={w} data-height={h} data-step={settings.step} data-zoom={fmt(view.zoom)}
    onDoubleClick={e=>{
      const cell=(e.target as SVGElement).closest('[data-cell]')?.getAttribute('data-cell');
      if(cell && (c.mode==='select'||c.mode==='sheet'))editStamp(cell);
    }}
    onContextMenu={e=>e.preventDefault()} onPointerLeave={()=>{if(!drag.current)hover(undefined);}}
    onPointerDown={e=>{
      if(pinch.down(e)){drag.current=undefined;ghost(undefined);hover(undefined);return;}
      if(!e.isPrimary) return;
      e.currentTarget.focus();
      if(e.button===2){ c.start();return; }
      const node=e.target as SVGElement;
      const entity=pickTarget(c,node,e.clientX,e.clientY);
      const pan=e.button===1 || space.current || c.mode==='pan';
      if(!pan && c.mode==='select' && !entity && node.closest('[data-cell]')) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current={x:e.clientX,y:e.clientY,start:point(e).point,entity,grip:node.hasAttribute('data-grip')?Number(node.getAttribute('data-grip')):undefined,pan};
      e.preventDefault();
    }}
    onPointerMove={e=>{
      if(pinch.move(e))return;
      if (!e.isPrimary) return;
      if(c.mode==='select'&&!drag.current){position(point(e).point,'');return;}
      const d=drag.current;
      if(d?.pan){
        const dx=e.clientX-d.x,dy=e.clientY-d.y;
        setView(prev=>({...prev,x:prev.x+dx,y:prev.y+dy}));d.x=e.clientX;d.y=e.clientY;return;
      }
      const {point:p,label}=point(e);
      hover(p);mark(label ?? '');position(p,label ?? '');
      if(d?.entity && c.mode==='select' && Math.hypot(e.clientX-d.x,e.clientY-d.y)>4) {
        d.moved=true;
        const by=delta(d.start,p);
        const shift=by.map(v=>!e.altKey && settings.snap && settings.grid ? Math.round(v/settings.step)*settings.step : v) as [number,number];
        try {ghost(reshape(d.entity,d.grip,shift));}
        catch {ghost(undefined);}
      }
    }}
    onPointerUp={e=>{
      if(pinch.up(e))return;
      if(!e.isPrimary)return;
      const d=drag.current;drag.current=undefined;
      if(!d || d.pan)return;
      if(d.moved) {
        if(move)void c.commit(move,move.id);else c.warn('Недопустимая точка');
        ghost(undefined);return;
      }
      const p=point(e).point;
      c.pick(p,d.entity); hover(undefined);
    }}
    onPointerCancel={e=>{pinch.up(e);drag.current=undefined;ghost(undefined);hover(undefined);}} tabIndex={0}>
    <defs>
      <pattern id="kd-grid" width={stride} height={stride} patternUnits="userSpaceOnUse" y={h}>
        <circle cx={0} cy={0} r={1.2/k} fill="#82a2bd"/>
      </pattern>
    </defs>
    <g transform={`translate(${x} ${y}) scale(${k})`}>
      <rect {...area} fill="white" className={c.sheet?'kd-paper':''}/>
      {settings.grid && <rect {...area} fill="url(#kd-grid)"/>}
      <g data-print="" color="#15181d">
        <defs>
          <pattern id="draft-hatch" patternUnits="userSpaceOnUse" width={3*unit} height={3*unit} patternTransform="rotate(45)">
            <path d={`M0 0V${3*unit}`} stroke="#20252b" strokeWidth={.4*unit}/>
          </pattern>
        </defs>
        {frame}
        <g transform={transform} data-model="">{objects}</g>
      </g>
      <g transform={transform}>
        <g className="kd-hits" style={{'--hit':11*px} as React.CSSProperties}>
          {hits}
        </g>
        {c.mode==='select'&&c.selected&&<Grips entity={c.selected} px={px}/>}
        <g pointerEvents="none">
          {c.extraPreview(cursor).map((g,i)=><g key={i} color="#0581df" opacity=".8"><DraftInk value={g} list={c.list} u={unit}/></g>)}
          {preview && <g color="#0581df" opacity=".85"><DraftInk value={preview} list={c.list} u={unit}/></g>}
          {c.points.map((p,i)=>
            <rect key={i} x={p[0]-3*px} y={p[1]-3*px} width={6*px} height={6*px} fill="#0c78cf"/>)}
          {cursor && c.mode!=='select' && c.mode!=='pan' && <g transform={`translate(${cursor}) scale(${px})`}>
            <path d="M-14 0H14M0 -14V14" stroke="#156bab" strokeWidth="1.1"/>
            {snap && <rect x={-5} y={-5} width={10} height={10} fill="none" stroke="#069448" strokeWidth={2}/>}
          </g>}
        </g>
      </g>
    </g>
  </svg>;
});
