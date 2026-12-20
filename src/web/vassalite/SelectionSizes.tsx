import {useState,useRef,useLayoutEffect,type CSSProperties} from 'react';
import type {Item} from '../../contracts/objects';
import {stretching} from './Stretch';
import {dimensionsOf} from '../../contracts/primitive';
import type {Objects} from './useObjects';

const labels=['Ширина','Длина','Высота'];

function linkedCircle(item:Item):boolean{
  return !!item.children&&(item.pattern?.kind==='circular'||item.children.some(linkedCircle));
}

export function SelectionSizes({o}:{o:Objects}){
  const p=o.one?.shape;
  const cylinder=o.cylinder;
  const wall=p&&(p.kind==='tube'||p.kind==='torus');
  const sizes=p?dimensionsOf(p):o.selection?.size;
  if(!sizes)return null;
  const ids=o.chosen.map(c=>c.id);
  const circular=o.chosen.some(linkedCircle);
  // Scale the existing mesh while dragging. The kernel receives just the final value.
  // Wrapped and skewed profiles, teeth and walls need an actual rebuild.
  function preview(i:number){
    if(p?.wrapRadius||p?.deform||circular)return;
    return (v?:number)=>{
      if(v===undefined){o.preview(ids);return;}
      const frame=p?o.localFrame():o.selection!;
      const next:[number,number,number]=[...frame.size];
      next[i]=v;
      o.preview(ids,stretching(frame,4+i,next).move);
    };
  }
  return <div className="a3-basic">
    {cylinder&&<Measure label="Диаметр" n={cylinder.width} change={o.diameter} locked={o.locked}/>}
    {sizes.map((n,i)=>{
      if(p&&((cylinder&&i<2)||(p.kind==='text'&&i===2)||(p.kind==='torus'&&!p.independent&&i===2)))return null;
      return <Measure key={i} label={labels[i]} n={n} preview={preview(i)}
        locked={o.locked||circular} change={value=>{
        if(p)o.profile(i,value);
        else{
          const target:[number,number,number]=[...sizes];
          target[i]=value;
          o.stretch(4+i,target);
        }
      }}/>;
    })}
    {circular&&<small>Размеры кругового массива меняются через исходную фигуру в составе группы.</small>}
    {wall&&<Measure label="Стенка" n={p.wall} locked={o.locked} change={wall=>o.setShape({...p,wall})} max={Math.ceil(p.width*50-1)/100}/>}
    {p?.kind==='parapet'&&<Measure label="Зубцы" n={p.wall} locked={o.locked} change={wall=>o.setShape({...p,wall})} max={60} count/>}
  </div>;
}

type Props={label:string;n:number;change(value:number):void;locked:boolean;preview?(value?:number):void;max?:number;count?:boolean};

function Measure({label,n,change,locked,preview,max=100000,count=false}:Props){
  const [draft,set]=useState<string>();
  const restore=useRef<(()=>void)|undefined>(undefined);
  function reset(){
    restore.current?.();
    restore.current=undefined;
    set(undefined);
  }
  useLayoutEffect(()=>()=>restore.current?.(),[]);
  const min=count?1:.01;
  const value=draft===undefined?n:Number(draft);
  const valid=value>=min&&value<=max&&(!count||Number.isInteger(value));
  function apply(){
    reset();
    if(valid&&draft!==undefined&&Math.abs(value-n)>1e-8)change(value);
  }
  const high=Math.min(max,Math.max(100,n*2));
  const step=count?1:high<10 ? .01 : .1;
  return <div className="a3-size">
    <span>{label}</span>
    <input aria-label={label+' ползунком'} type="range" disabled={locked} min={step} max={high} step={step}
      style={{'--fill':Math.min(100,100*(valid?value:n)/high)+'%'} as CSSProperties}
      value={valid?value:n} onChange={e=>{
        set(e.currentTarget.value);
        if(preview){
          preview(e.currentTarget.valueAsNumber);
          restore.current=()=>preview();
        }
      }}
      onPointerUp={apply} onPointerCancel={reset} onKeyDown={e=>{
        if(e.key==='Escape'){e.stopPropagation();reset();}
      }} onKeyUp={apply} onBlur={apply}/>
    <input aria-label={label+' в свойствах'} type="number" inputMode={count?'numeric':'decimal'}
      min={min} max={max} step={count?1:'any'} disabled={locked} aria-invalid={!valid}
      value={draft??Number(n.toFixed(4))} onFocus={e=>e.currentTarget.select()}
      onChange={e=>set(e.currentTarget.value)} onBlur={apply} onKeyDown={e=>{
        if(e.key==='Enter')e.currentTarget.blur();
        if(e.key==='Escape'){e.stopPropagation();set(undefined);}
      }}/>
  </div>;
}
