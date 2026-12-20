import {useLayoutEffect,useRef,type ReactNode} from 'react';
import './paletteStrip.css';

/** Same list for a side column and for the bottom strip. A horizontal
 * mouse wheel/trackpad and native touch scrolling stay with the browser. */
export function PaletteStrip({children,filter}:{children:ReactNode;filter:string}){
  const ref=useRef<HTMLDivElement>(null);
  const backward=useRef<HTMLButtonElement>(null);
  const forward=useRef<HTMLButtonElement>(null);
  useLayoutEffect(()=>{
    const list=ref.current!;
    const prev=backward.current!,next=forward.current!;
    list.scrollTo(0,0);
    const sync=()=>{
      const dx=list.scrollWidth-list.clientWidth-list.scrollLeft;
      prev.disabled=list.scrollLeft<=2;
      next.disabled=dx<=2;
    };
    function wheel(e:WheelEvent){
      if(e.ctrlKey||e.shiftKey||e.deltaX||!e.deltaY||list.scrollWidth<=list.clientWidth+1)return;
      e.preventDefault();
      list.scrollLeft+=e.deltaY*(e.deltaMode===1?30:1);
    }
    const observer=new ResizeObserver(sync);
    observer.observe(list);
    list.addEventListener('scroll',sync);
    list.addEventListener('wheel',wheel,{passive:false});
    sync();
    return ()=>{observer.disconnect();list.removeEventListener('scroll',sync);list.removeEventListener('wheel',wheel);};
  },[filter]);
  function scroll(by:number){
    const list=ref.current!;
    list.scrollBy({left:by*Math.max(64,list.clientWidth-94),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  }
  return <>
    <div className="a3-list" ref={ref}>{children}</div>
    {[-1,1].map(n=><button key={n} ref={n<0?backward:forward} type="button" className={'a3-browse '+(n<0?'prev':'next')}
      aria-label={n<0?'Предыдущие фигуры':'Следующие фигуры'} onClick={()=>scroll(n)}>
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3 5 5-5 5" fill="none"
        stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>
    </button>)}
  </>;
}
