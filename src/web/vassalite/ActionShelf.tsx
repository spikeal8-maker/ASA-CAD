import {useEffect,useRef,useState,type ReactNode} from 'react';
import {ToolIcon} from './ToolIcon';
import type {Objects} from './useObjects';
import './actionShelf.css';

export function ActionShelf({o,busy,children,history}:{o:Objects;busy:boolean;children:ReactNode;history?:ReactNode}){
  const [expanded,expand]=useState(false);
  const bar=useRef<HTMLDivElement>(null);
  const actions=useRef<HTMLDivElement>(null);
  const more=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    if(!expanded)return;
    function outside(e:Event){
      if(e.target instanceof Node&&!bar.current?.contains(e.target))expand(false);
    }
    function escape(e:KeyboardEvent){
      if(e.key!=='Escape')return;
      e.stopPropagation();
      expand(false);
      more.current?.focus();
    }
    document.addEventListener('pointerdown',outside,true);
    document.addEventListener('focusin',outside);
    document.addEventListener('keydown',escape,true);
    return ()=>{
      document.removeEventListener('pointerdown',outside,true);
      document.removeEventListener('focusin',outside);
      document.removeEventListener('keydown',escape,true);
    };
  },[expanded]);
  return <div className="a3-shelf" ref={bar} data-open={expanded}>
    {history}
    {o.split&&<button disabled={busy} onClick={()=>{expand(false);o.switchView();}}
      aria-label={o.resultOnly?'Показать исходные фигуры':'Показать результат операций'}>
      {o.resultOnly?'Фигуры':'Результат'}</button>}
    {o.active&&<button className="a3-multi" aria-label="Выбор нескольких" title="Выбор нескольких"
      aria-pressed={o.multi} data-command-id="feature.objects" disabled={busy}
      onClick={()=>{expand(false);o.open(false);o.tab('move');o.multiple(!o.multi);actions.current?.scrollTo(0,0);}}>
      <ToolIcon name="multi"/>{o.multi?'Готово':'Выбор +'}
    </button>}
    <div className="a3-actions" ref={actions} role="toolbar" aria-label="Инструменты" onClickCapture={e=>{
      if(!(e.target instanceof Element)||!e.target.closest('button:enabled'))return;
      if(o.multi)o.multiple(false);
      if(expanded)expand(false);
    }}>{children}</div>
    <button className="a3-more" ref={more} aria-label="Все инструменты" title="Все инструменты"
      aria-expanded={expanded} onClick={()=>expand(!expanded)}>
      {expanded?<ToolIcon name="close"/>:<svg width="21" height="21" viewBox="0 0 21 21" aria-hidden="true">
        {[4,10.5,17].map(x=><circle key={x} cx={x} cy="10.5" r="2" fill="currentColor"/>)}
      </svg>}
    </button>
  </div>;
}

export function CatalogToggle({open,toggle}:{open:boolean;toggle():void}){
  return <button className="a3-fold" aria-label="Каталог фигур" title={open?'Свернуть каталог':'Показать фигуры'}
    aria-expanded={open} onClick={toggle}><span>Фигуры</span>
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d="m6 3 5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  </button>;
}
