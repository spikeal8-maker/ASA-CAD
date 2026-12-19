import {useEffect,useRef,type PointerEvent} from 'react';
import { world,floor,type Frame } from '../../contracts/spatial';
import { turned } from '../../contracts/primitive';
import { animateTile,leaveTile } from './ShapeMotion';
import type { Draft } from './Inspector';
import type { Tile } from './catalog';

type Grab={x:number;y:number;pointer:number;source:Element;tile:Tile;dragging:boolean};
export function useTileDrag(choose:(tile:Tile,x:number,y:number)=>void,free:boolean,
  pick:(x:number,y:number)=>{x:number;y:number}|null|undefined,plane:Frame,preview:(next?:Draft)=>void,
  locate:(tile:Tile,x:number,y:number)=>Draft|undefined){
  const gesture=useRef<Grab|undefined>(undefined);
  const block=useRef(false);

  // While the pointer is over the palette there is no camera ray yet.
  // Reuse the gallery renderer there, then hand off to the actual scene mesh.
  const floating=useRef<HTMLDivElement|null>(null);
  function carry(tile:Tile,x:number,y:number){
    let host=floating.current;
    if(!host){
      host=floating.current=document.createElement('div');
      host.className='a3-carry';
      host.setAttribute('aria-hidden','true');
      document.body.append(host);
      void animateTile(host,tile,true);
    }
    host.style.transform='translate3d('+x+'px,'+y+'px,0)';
  }
  function release(){
    if(!floating.current)return;
    leaveTile();floating.current.remove();floating.current=null;
  }
  useEffect(()=>{
    window.addEventListener('blur',cancelDrag);
    return ()=>{window.removeEventListener('blur',cancelDrag);release();};
  },[]);

  function beginDrag(e:PointerEvent,tile:Tile){
    if(e.button!==0||!e.isPrimary)return;
    block.current=false;
    gesture.current={x:e.clientX,y:e.clientY,pointer:e.pointerId,source:e.currentTarget,tile,dragging:false};
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function dragTile(e:PointerEvent){
    const g=gesture.current;
    if(!g||e.pointerId!==g.pointer)return;
    if(!(e.buttons&1)){cancelDrag();return;}
    if(!g.dragging&&Math.hypot(e.clientX-g.x,e.clientY-g.y)<5)return;
    if(!g.dragging){leaveTile();block.current=true;g.dragging=true;g.source.setAttribute('data-carry','');}
    if(free){
      const next=locate(g.tile,e.clientX,e.clientY);
      if(next){release();preview(next);return;}
    }
    const pt=free?null:pick(e.clientX,e.clientY);
    if(!pt){if(!floating.current)preview(undefined);carry(g.tile,e.clientX,e.clientY);return;}
    release();
    const [x,y,z]=world(plane,[pt.x,pt.y,0]);
    const value={...g.tile.value,x,y:!free&&turned(g.tile.value.kind)?0:y,...(plane!==floor&&free&&{basis:plane.axes})};
    preview({value,color:g.tile.color,z:free?z:undefined});
  }
  function cancelDrag(){if(!gesture.current)return;gesture.current.source.removeAttribute('data-carry');gesture.current=undefined;release();preview(undefined);}
  function endDrag(e:PointerEvent){
    const g=gesture.current;
    if(!g||e.pointerId!==g.pointer)return;
    cancelDrag();
    if(!g.dragging)return;
    const target=document.elementFromPoint(e.clientX,e.clientY);
    if(target?.closest('.a3-stage'))choose(g.tile,e.clientX,e.clientY);
  }
  return {beginDrag,dragTile,endDrag,cancelDrag,skipClick(){const skip=block.current;block.current=false;return skip;}};
}
