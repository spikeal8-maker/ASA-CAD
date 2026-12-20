import {useLayoutEffect,useRef} from 'react';

const key='asa3d-desktop-catalog-width';
export function PaletteEdge(){
  const bar=useRef<HTMLDivElement>(null);
  const start=useRef<{x:number;size:number;latest?:number}|undefined>(undefined);
  function set(size?:number,commit=true){
    const el=bar.current!,owner=el.parentElement!;
    const value=size===undefined?'':Math.max(198,Math.min(344,Math.round(size)))+'px';
    owner.style.setProperty('--catalog-user',value);
    if(!commit)return;
    el.setAttribute('aria-valuenow',String(Math.round(owner.querySelector('aside')!.getBoundingClientRect().width)));
    try{if(value)localStorage.setItem(key,value);else localStorage.removeItem(key);}catch{/* Optional preference. */}
  }
  useLayoutEffect(()=>{
    let w=NaN;
    try{w=parseFloat(localStorage.getItem(key)??'');}catch{/* Optional preference. */}
    set(Number.isFinite(w)?w:undefined);
  },[]);
  return <div ref={bar} className="a3-edge" role="separator" tabIndex={0} aria-orientation="vertical"
    aria-label="Ширина каталога" aria-valuemin={198} aria-valuemax={344}
    title="Потяните для изменения ширины. Двойной щелчок — исходная ширина"
    onDoubleClick={()=>set()} onKeyDown={e=>{
      if(e.key==='Home')set();
      else if(e.key==='ArrowLeft'||e.key==='ArrowRight')set(Number(e.currentTarget.getAttribute('aria-valuenow'))+(e.key==='ArrowLeft'?8:-8));
      else return;
      e.preventDefault();
    }} onPointerDown={e=>{
      if(e.button!==0||!e.isPrimary)return;
      e.currentTarget.setPointerCapture(e.pointerId);
      start.current={x:e.clientX,size:e.currentTarget.parentElement!.querySelector('aside')!.getBoundingClientRect().width};
    }} onPointerMove={e=>{
      if(e.currentTarget.hasPointerCapture(e.pointerId)&&start.current){
        start.current.latest=start.current.size+start.current.x-e.clientX;
        set(start.current.latest,false);
      }
    }} onLostPointerCapture={()=>{
      if(start.current?.latest!==undefined)set(start.current.latest);
      start.current=undefined;
    }}/>;
}
