import { forwardRef, useImperativeHandle, useEffect, useRef, useState, type RefObject } from 'react';
import { angle, distance, type Point } from '../../../contracts/drafting';
import { fmt } from './geometry';
import type { DraftController } from './useDraftCommands';
import type { DraftView } from './DraftCanvas';

function read(key:string) {
  try {return localStorage.getItem('asa-cad:drawing:'+key);} catch {return null;}
}
function store(key:string,value:string) {
  try {localStorage.setItem('asa-cad:drawing:'+key,value);} catch { /* Keep session settings. */ }
}

export function PanelDivider(){
  const divider=useRef<HTMLDivElement>(null);
  function resize(width:number) {
    const body=divider.current?.parentElement;
    if(!body)return;
    if(!width)body.style.removeProperty('--tree-width');
    else body.style.setProperty('--tree-width',Math.max(245,Math.min(620,width))+'px');
  }
  useEffect(()=>{resize(Number(read('tree')));},[]);
  function set(value:number){resize(value);store('tree',String(value));}
  return <div className="kd-divider" role="separator" aria-label="Граница панели дерева" aria-orientation="vertical"
    title="Потяните для изменения ширины. Двойной щелчок сбрасывает ширину" ref={divider} tabIndex={0}
    onDoubleClick={()=>set(0)}
    onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)}
    onPointerMove={e=>{
      if(e.currentTarget.hasPointerCapture(e.pointerId))resize(e.clientX-e.currentTarget.previousElementSibling!.getBoundingClientRect().left);
    }}
    onPointerUp={e=>set(e.currentTarget.previousElementSibling!.getBoundingClientRect().width)}
    onKeyDown={e=>{
      if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
        e.preventDefault();set(e.currentTarget.previousElementSibling!.getBoundingClientRect().width+(e.key==='ArrowRight'?16:-16));
      }else if(e.key==='Home'){e.stopPropagation();set(0);}
    }}/>;
}

export interface Fields {scale(value:number):void; point(p:Point):void}
export const ViewControls=forwardRef<Fields,{c:DraftController;view:RefObject<DraftView>}>(function ViewControls({c,view},ref) {
  const [paper,setPaper]=useState(()=>read('paper')==='gray');
  const [fold,setFold]=useState(()=>read('fold')==='true');
  const root=useRef<HTMLDivElement>(null);
  const zoom=useRef<HTMLInputElement>(null);
  const x=useRef<HTMLInputElement>(null),y=useRef<HTMLInputElement>(null);
  useEffect(()=>{
    const workspace=root.current!.closest('.kd-workspace')!;
    workspace.classList.toggle('kd-folded',fold);
    workspace.classList.toggle('kd-gray',paper);
  },[fold,paper]);
  const actual=useRef(1);
  useImperativeHandle(ref,()=>({
    scale(z){actual.current=z;zoom.current!.value=fmt(z*100);},
    point(p){
      if(x.current?.readOnly && y.current){
        x.current.value=fmt(p[0]);y.current.value=fmt(p[1]);
      }
    }
  }),[]);
  const enabled=!!c.extra&&!c.targetStep||(c.mode==='copyVector'||c.mode==='reflectLine')&&!!c.selected||!!c.build&&(!c.baseHint||!!c.selected)||!!c.type && (!c.radial||!!c.selected)||c.mode==='distance'||c.mode==='traceImage';
  function point(){
    if(!enabled)return;
    const values=[x.current!,y.current!].map(el=>el.value.trim()?Number(el.value.replace(',','.')):NaN);
    if(!values.every(Number.isFinite)){c.warn('Введите обе координаты точки');return;}
    c.pick([values[0],values[1]]);x.current!.focus();x.current!.select();
  }
  return <div ref={root} className="kd-coordinates">
    <input aria-label="Масштаб экрана, %" title="100% — исходный масштаб окна" ref={zoom} inputMode="decimal"
      onFocus={e=>e.target.select()} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}
      onBlur={e=>{
        const n=Number(e.target.value.replace(',','.'));
        const current=actual.current;
        e.target.value=fmt(current*100);
        if(Number.isFinite(n)&&n>0)view.current?.zoom(n/(100*current));
      }}/>%
    {(['X','Y'] as const).map((axis,i)=><label key={axis}>{axis}
      <input ref={i?y:x} aria-label={'Координата '+axis+', мм'} inputMode="decimal" readOnly={!enabled}
        onFocus={e=>e.target.select()}
        onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();if(i)point();else y.current?.focus();}}}/>
    </label>)}
    {enabled&&<button title="Указать точку по координатам" onClick={point}>↵</button>}
    <button title="Серый фон за листом" aria-pressed={paper} onClick={()=>{setPaper(!paper);store('paper',paper?'white':'gray');}}>◩</button>
    <button title={fold?'Развернуть ленту':'Свернуть ленту'} onClick={()=>{setFold(!fold);store('fold',String(!fold));}}>{fold?'⌄':'⌃'}</button>
  </div>;
});

export function showPosition(status:HTMLSpanElement|null,a:Point|undefined,p:Point,label:string){
  if(!status)return;
  status.textContent=(a?'L '+fmt(distance(a,p))+'  ∠ '+fmt(angle(a,p)*180/Math.PI)+'°　':'')+
    label+'　X '+fmt(p[0])+'　Y '+fmt(p[1])+' мм';
}
