import {useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import type {ParameterPanelProps} from '../ParameterPanelTypes';
import {draggedOffset,observeAxis,type ProjectedAxis} from '../viewport/FaceProjection';

interface Drag {
  axis:ProjectedAxis; id:number; x:number; y:number;
  start:number; previous:string; button:HTMLButtonElement;
}

export function PressPullHandle({p}:{p:ParameterPanelProps}){
  const x=p.pressPull;
  const marker=useRef<HTMLSpanElement>(null);
  const [host,setHost]=useState<HTMLElement|null>(null);
  const [axis,setAxis]=useState<ProjectedAxis|null>(null);
  const drag=useRef<Drag|null>(null);
  const pending=useRef(0);
  const editing=useRef(x);
  editing.current=x;
  const point=p.selectedPick?.point,selection=x.selected;
  useLayoutEffect(()=>{
    if(!point||!selection)return;
    const node=marker.current?.closest('.cad-app')?.querySelector<HTMLElement>('.cad-viewport');
    if(!node)return;
    setHost(node);
    return observeAxis(node,point,selection.direction,selection.side,setAxis);
  },[point,selection]);

  function end(cancel:boolean){
    const d=drag.current;
    if(!d)return;
    drag.current=null;
    cancelAnimationFrame(pending.current);
    if(d.button.hasPointerCapture(d.id))d.button.releasePointerCapture(d.id);
    if(cancel)editing.current.change(d.previous);
  }
  useLayoutEffect(()=>{
    const escape=(event:KeyboardEvent)=>{
      if(event.key!=='Escape'||!drag.current)return;
      event.preventDefault();
      event.stopImmediatePropagation();
      end(true);
    };
    const abort=()=>end(true);
    window.addEventListener('keydown',escape,true);
    window.addEventListener('blur',abort);
    return ()=>{
      window.removeEventListener('keydown',escape,true);
      window.removeEventListener('blur',abort);
      end(false);
    };
  },[]);
  const anchor=<span ref={marker} hidden/>;
  if(!host||!axis||!selection||!point||x.busy)return anchor;
  const {ux,uy}=axis;
  const offset=Number.isFinite(x.offset)?x.offset:0;
  const displacement=axis.scale*offset/(1+axis.depth*offset);
  const preview=Number.isFinite(displacement)?Math.max(-115,Math.min(115,displacement)):0;
  // Keep the handle under the pointer as the offset crosses zero.
  const distance=34+preview;
  const angle=Math.atan2(uy,ux);
  const trail=angle+(distance<0?Math.PI:0);
  const arrow=angle+(preview<0?Math.PI:0);
  const title=axis.vertical?'Потяните вверх, чтобы увеличить размер, или вниз, чтобы уменьшить':'Потяните по нормали к грани';
  const move=(e:React.PointerEvent,flush=false)=>{
    const d=drag.current;
    if(!d||d.id!==e.pointerId)return;
    const delta=(e.clientX-d.x)*d.axis.ux+(e.clientY-d.y)*d.axis.uy;
    const next=draggedOffset(d.axis,d.start,delta);
    cancelAnimationFrame(pending.current);
    if(next===undefined)return;
    const update=()=>editing.current.change(String(next));
    if(flush)update();else pending.current=requestAnimationFrame(update);
  };
  return <>{anchor}{createPortal(<div className="press-handle" style={{left:axis.x,top:axis.y}}>
    <i style={{width:Math.abs(distance),transform:'rotate('+trail+'rad)'}}/>
    <button type="button" title={title} aria-label={title} data-vertical={axis.vertical}
      style={{left:ux*distance,top:uy*distance,transform:'translate(-50%,-50%) rotate('+arrow+'rad)'}}
      onPointerDown={e=>{
        if(e.button!==0||drag.current)return;
        e.preventDefault();e.stopPropagation();
        const button=e.currentTarget;
        button.setPointerCapture(e.pointerId);
        drag.current={axis,id:e.pointerId,x:e.clientX,y:e.clientY,start:offset,previous:x.text,button};
      }}
      onPointerMove={e=>move(e)}
      onPointerUp={e=>{if(e.pointerId===drag.current?.id){move(e,true);end(false);}}}
      onPointerCancel={()=>end(true)} onLostPointerCapture={()=>end(true)}
      onKeyDown={e=>{
        const inc=e.key==='ArrowUp'?1:e.key==='ArrowDown'?-1:0;
        if(inc){e.preventDefault();e.stopPropagation();x.change(String(offset+inc));}
      }}>
      <svg width="34" height="26" viewBox="0 0 34 26" aria-hidden="true">
        <path d="M2 9.5H17V3L32 13 17 23V16.5H2Z" stroke="white" strokeWidth="1.6" strokeLinejoin="round" />
      </svg>
    </button>
  </div>,host)}</>;
}
