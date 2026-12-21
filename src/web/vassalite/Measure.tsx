import {useState,useRef,useLayoutEffect,type CSSProperties} from 'react';

type Props={
  label:string;n:number;change(value:number):void;locked:boolean;preview?(value?:number):void;
  max?:number;min?:number;count?:boolean;hint?:string;live?:boolean;
};

/** One undo operation per drag. Transient previews never enter the project. */
export function Measure({label,n,change,locked,preview,max=100000,min,count=false,hint,live}:Props){
  const [draft,set]=useState<string>();
  const active=useRef<{original:number;clear?:()=>void;restore:()=>void}|undefined>(undefined);
  useLayoutEffect(()=>()=>active.current?.clear?.(),[]);
  const low=min??(count?1:.01);
  const high=Math.min(max,Math.max(100,n*2));
  const step=count?1:high<.1 ? .001 : high<1 ? .01 : .1;
  const from=min??Math.min(high,step);
  const value=draft===undefined?n:Number(draft);
  function accepts(v:number){
    return Number.isFinite(v)&&v>=low&&v<=max&&(!count||Number.isInteger(v));
  }
  const valid=draft!==''&&accepts(value);
  const pct=Math.max(0,Math.min(100,100*((valid?value:n)-from)/(high-from||1)));
  function input(text:string,range:boolean){
    if(!active.current)active.current={original:n,clear:preview&&(()=>preview()),restore:()=>change(n)};
    set(text);
    if(range){
      if(live)change(Number(text));
      else preview?.(Number(text));
    }else if(preview&&min!==undefined)preview(text&&accepts(Number(text))?Number(text):undefined);
  }
  function finish(commit:boolean){
    const start=active.current;
    if(!start)return;
    active.current=undefined;
    start.clear?.();
    set(undefined);
    if(commit&&valid){
      if(Math.abs(value-n)>1e-8)change(value);
    }else if(live&&n!==start.original)start.restore();
  }
  return <div className="a3-size" title={hint}>
    <span>{label}</span>
    <input aria-label={label+' ползунком'} type="range" disabled={locked} min={from} max={high} step={step}
      style={{'--fill':pct+'%'} as CSSProperties} value={valid?value:n} onChange={e=>input(e.currentTarget.value,true)}
      onPointerUp={()=>finish(true)} onPointerCancel={()=>finish(false)} onKeyDown={e=>{
        if(e.key==='Escape'){e.stopPropagation();finish(false);}
      }} onKeyUp={()=>finish(true)} onBlur={()=>finish(true)}/>
    <input aria-label={label+' в свойствах'} type="number" inputMode={count?'numeric':'decimal'}
      min={low} max={max} step={count?1:'any'} disabled={locked} aria-invalid={!valid}
      value={draft??Number(n.toFixed(4))} onFocus={e=>e.currentTarget.select()}
      onChange={e=>input(e.currentTarget.value,false)} onBlur={()=>finish(true)} onKeyDown={e=>{
        if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}
        if(e.key==='Escape'){e.stopPropagation();finish(false);}
      }}/>
  </div>;
}
