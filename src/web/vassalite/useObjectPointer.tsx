import { useEffect,useRef,type PointerEvent } from 'react';
import type { Item } from '../../contracts/objects';
import { apply,project,type Frame,type V3 } from '../../contracts/spatial';
import type { createPlacement } from './Placement';

type View=ReturnType<typeof createPlacement>['view'];
type Gesture={
  id:number; x:number; y:number; ids:string[]; add:boolean; duplicate:boolean; hit:ReturnType<View['select']>;
  orbit:boolean; moved:boolean; delta:V3;
};

export function useObjectPointer(view:View,items:Item[],keys:string[],multi:boolean,step:number,plane:Frame,
  enabled:boolean,select:(ids:string[],base?:boolean)=>void,move:(ids:string[],delta:V3,duplicate:boolean)=>void){
  const drag=useRef<Gesture|undefined>(undefined);
  const marquee=useRef<HTMLDivElement>(null);
  function end(){
    const g=drag.current;
    if(g?.hit&&g.moved){view.slide(g.ids,0,0);if(g.duplicate)view.ghost();}
    if(marquee.current)marquee.current.hidden=true;
    drag.current=undefined;
  }
  useEffect(()=>{
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')end();};
    window.addEventListener('keydown',escape);
    return ()=>window.removeEventListener('keydown',escape);
  },[view]);
  function pointer(e:PointerEvent){
    if(!(e.target instanceof HTMLCanvasElement))return;
    if(!e.isPrimary){
      if(e.type==='pointerdown'&&drag.current?.orbit)end();
      return;
    }
    const canvas=e.target;
    if(e.type==='pointerup')canvas.style.cursor='default';
    const x=e.clientX,y=e.clientY;
    if(!enabled){end();return;}
    if(e.type==='pointerdown'){
      if(e.button!==0)return;
      end();
      const hit=view.select(x,y);
      const add=e.shiftKey||e.ctrlKey||e.metaKey||multi;
      const ids=hit?(add?[...keys.filter(k=>k!==hit.id),...(keys.includes(hit.id)?[]:[hit.id])]:
        keys.includes(hit.id)?keys:[hit.id]):[];
      const orbit=!hit&&e.pointerType==='touch'&&!add;
      if(!orbit){
        canvas.setPointerCapture(e.pointerId);
        e.stopPropagation();
      }
      drag.current={id:e.pointerId,x,y,ids,add,duplicate:e.altKey,hit,orbit,moved:false,delta:[0,0,0]};
      return;
    }
    const g=drag.current;
    if(!g||e.pointerId!==g.id){
      // Part picking and its extra render pass are not used by the object editor.
      if(e.type==='pointermove'&&!e.buttons&&e.pointerType==='mouse'){
        e.stopPropagation();
        canvas.style.cursor=view.over(x,y)?'grab':'default';
      }
      return;
    }
    if(!g.orbit)e.stopPropagation();
    if(e.type==='pointercancel'||e.type==='lostpointercapture'||(e.type==='pointermove'&&!(e.buttons&1))){
      end();return;
    }
    const up=e.type==='pointerup';
    if(Math.hypot(x-g.x,y-g.y)>(e.pointerType==='touch'?6:3))g.moved=true;
    if(g.orbit){
      if(up){end();if(!g.moved)select([],!!view.support(x,y)?.base);}
      return;
    }
    if(!g.moved){
      if(up){end();select(!g.add&&g.hit?[g.hit.id]:g.ids,!g.add&&!g.hit&&!!view.support(x,y)?.base);}
      return;
    }
    if(!g.hit){
      const r=canvas.getBoundingClientRect(),left=Math.min(g.x,x)-r.left,top=Math.min(g.y,y)-r.top;
      const width=Math.abs(x-g.x),height=Math.abs(y-g.y);
      if(up){
        const found=view.inside(left,top,width,height);
        end();
        select(g.add?[...new Set([...keys,...found])]:found);
      }else if(marquee.current){
        marquee.current.hidden=false;
        Object.assign(marquee.current.style,{left:left+'px',top:top+'px',width:width+'px',height:height+'px'});
      }
      return;
    }
    if(g.add&&e.shiftKey&&!multi){
      g.add=false;g.ids=keys.includes(g.hit.id)?keys:[g.hit.id];
    }
    if(g.add||items.some(item=>g.ids.includes(item.id)&&item.locked)){
      if(up){end();select(g.ids);}
      return;
    }
    const pos=g.hit.offset(x,y);
    if(pos){
      const snap=(v:number)=>step?Math.round(v/step)*step:v;
      const local=project(plane.axes,[pos.x,pos.y,pos.z]).map(snap) as V3;
      if(e.shiftKey)local[Math.abs(local[0])>Math.abs(local[1])?1:0]=0;
      const delta=apply(plane.axes,local);
      if(!up&&g.duplicate&&!g.delta.some(Boolean)&&delta.some(Boolean))
        view.ghost(new Map(g.ids.map(id=>[id,(p:V3)=>p])));
      if(!up&&delta.some((n,i)=>n!==g.delta[i]))view.slide(g.ids,...delta);
      g.delta=delta;
    }
    if(up){
      end();
      if(g.delta.some(n=>n))move(g.ids,g.delta,g.duplicate);
      else select(g.ids);
    }
  }
  return {marquee,pointer};
}
