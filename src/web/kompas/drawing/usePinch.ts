import { useRef, type PointerEvent } from 'react';

type View={x:number;y:number;zoom:number};
type Touch=PointerEvent<SVGSVGElement>;
type XY={x:number;y:number};
export function usePinch(update:(change:(v:View)=>View)=>void){
  const fingers=useRef(new Map<number,XY>());
  const pinching=useRef(false);
  function frame(){
    const [a,b]=fingers.current.values();
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
  }
  function track(e:Touch){
    const r=e.currentTarget.getBoundingClientRect();
    fingers.current.set(e.pointerId,{x:e.clientX-r.left-r.width/2,y:e.clientY-r.top-r.height/2});
  }
  return {
    down(e:Touch){
      if(e.pointerType!=='touch')return false;
      track(e);
      if(fingers.current.size>=2){
        pinching.current=true;
        e.currentTarget.setPointerCapture(e.pointerId);
      }
      return pinching.current;
    },
    move(e:Touch){
      if(!fingers.current.has(e.pointerId))return false;
      if(fingers.current.size!==2){track(e);return pinching.current;}
      const before=frame();
      track(e);
      const after=frame();
      update(prev=>{
        const zoom=Math.max(.08,Math.min(80,prev.zoom*after.d/before.d));
        return {zoom,x:after.x+(prev.x-before.x)*zoom/prev.zoom,y:after.y+(prev.y-before.y)*zoom/prev.zoom};
      });
      return true;
    },
    up(e:Touch){
      const suppress=fingers.current.delete(e.pointerId)&&pinching.current;
      if(!fingers.current.size)pinching.current=false;
      return suppress;
    },
  };
}
