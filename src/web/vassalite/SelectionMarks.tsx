import {useLayoutEffect,useRef} from 'react';
import {mapping} from './GripMotion';
import type {frameBinding} from './SelectionFrame';
import {sizing} from './Stretch';
import type {Objects} from './useObjects';

/** Keep the entire canvas tappable while adding or removing objects. */
export function SelectionMarks({o,frame}:{o:Objects;frame:ReturnType<typeof frameBinding>}){
  const ref=useRef<HTMLDivElement>(null);
  const {chosen,exact}=o;
  useLayoutEffect(()=>{
    const root=ref.current!;
    const tags=Array.from(root.querySelectorAll('svg'));
    const centers=chosen.map(item=>sizing([item],exact).center);
    frame.set(camera=>{
      const project=mapping(camera,root.clientWidth,root.clientHeight);
      tags.forEach((el,i)=>{
        const [x,y]=project(centers[i]);
        el.style.transform='translate('+x+'px,'+y+'px)';
      });
    });
    return ()=>frame.set();
  },[chosen,exact,frame]);
  return <>
    <div ref={ref} className="a3-marks" aria-hidden="true">{chosen.map(item=>
      <svg key={item.id} width="19" height="19" viewBox="0 0 20 20">
        <circle cx="10" cy="10" r="9" fill="#1071c3" stroke="white" strokeWidth="1.5"/>
        <path d="m6 10 3 3 5-6" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>)}</div>
    <div className="a3-select-hint" role="status">Выбрано {chosen.length} · Нажимайте на фигуры или обведите рамкой</div>
  </>;
}
