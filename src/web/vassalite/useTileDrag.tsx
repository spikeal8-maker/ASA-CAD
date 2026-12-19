import {useRef,type PointerEvent} from 'react';
import { world,floor,type Frame } from '../../contracts/spatial';
import { turned } from '../../contracts/primitive';
import { leaveTile } from './ShapeMotion';
import type { Draft } from './Inspector';
import type { Tile } from './catalog';

type Grab={x:number;y:number;pointer:number;tile:Tile;dragging:boolean};
export function useTileDrag(choose:(tile:Tile,x:number,y:number)=>void,free:boolean,
  pick:(x:number,y:number)=>{x:number;y:number}|null|undefined,plane:Frame,preview:(next?:Draft)=>void){
  const gesture=useRef<Grab|undefined>(undefined);
  const block=useRef(false);

  function beginDrag(e:PointerEvent,tile:Tile){
    if(e.button!==0||!e.isPrimary)return;
    block.current=false;
    gesture.current={x:e.clientX,y:e.clientY,pointer:e.pointerId,tile,dragging:false};
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function dragTile(e:PointerEvent){
    const g=gesture.current;
    if(!g||e.pointerId!==g.pointer)return;
    if(!(e.buttons&1)){cancelDrag();return;}
    if(!g.dragging&&Math.hypot(e.clientX-g.x,e.clientY-g.y)<5)return;
    if(!g.dragging){leaveTile();block.current=true;g.dragging=true;}
    const pt=pick(e.clientX,e.clientY);
    if(!pt){preview(undefined);return;}
    const [x,y,z]=world(plane,[pt.x,pt.y,0]);
    const value={...g.tile.value,x,y:!free&&turned(g.tile.value.kind)?0:y,...(plane!==floor&&free&&{basis:plane.axes})};
    preview({value,color:g.tile.color,z:free?z:undefined});
  }
  function cancelDrag(){gesture.current=undefined;preview(undefined);}
  function endDrag(e:PointerEvent){
    const g=gesture.current;
    if(!g||e.pointerId!==g.pointer)return;
    cancelDrag();
    if(g.dragging&&pick(e.clientX,e.clientY))choose(g.tile,e.clientX,e.clientY);
  }
  return {beginDrag,dragTile,endDrag,cancelDrag,skipClick(){const skip=block.current;block.current=false;return skip;}};
}
