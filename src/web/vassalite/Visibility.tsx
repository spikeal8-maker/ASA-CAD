import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import type {Objects} from './useObjects';
import {ToolIcon} from './ToolIcon';
import './visibility.css';

export function Visibility({o,busy}:{o:Objects;busy:boolean}){
  const trigger=useRef<HTMLButtonElement>(null),panel=useRef<HTMLDivElement>(null);
  const [at,place]=useState<{top:number;left:number;maxHeight:number}>();
  const keyboard=useRef(false);
  const hidden=o.items.filter(c=>c.hidden);
  useEffect(()=>{
    if(!at)return;
    const buttons=()=>Array.from(panel.current?.querySelectorAll<HTMLButtonElement>('button:enabled')??[]);
    if(keyboard.current)buttons()[0]?.focus();
    const close=()=>place(undefined);
    function outside(e:Event){
      const el=e.target as Node;
      if(!trigger.current?.contains(el)&&!panel.current?.contains(el))close();
    }
    function key(e:KeyboardEvent){
      // Navigate the menu without nudging the model behind it.
      if(e.key==='ArrowUp'||e.key==='ArrowDown'){
        e.preventDefault();e.stopPropagation();
        const options=buttons();
        if(!options.length)return;
        const index=options.findIndex(el=>el===document.activeElement);
        const next=index<0?(e.key==='ArrowDown'?0:options.length-1):index+(e.key==='ArrowDown'?1:-1);
        options[(next+options.length)%options.length].focus();
      }else if(e.key==='Escape'){
        e.stopPropagation();close();trigger.current?.focus();
      }
    }
    document.addEventListener('keydown',key,true);
    document.addEventListener('pointerdown',outside,true);
    document.addEventListener('focusin',outside,true);
    window.addEventListener('resize',close);
    return ()=>{
      document.removeEventListener('keydown',key,true);
      document.removeEventListener('pointerdown',outside,true);
      document.removeEventListener('focusin',outside,true);
      window.removeEventListener('resize',close);
    };
  },[at]);
  const run=(action:()=>void)=>()=>{
    place(undefined);
    if(keyboard.current)trigger.current?.focus({preventScroll:true});
    action();
  };
  return <>
    <button title="Показать скрытые формы · Ctrl+Shift+H" aria-label="Показать скрытые формы" data-command-id="feature.objects"
      disabled={busy||!hidden.length} onClick={()=>o.reveal()}><ToolIcon name="reveal"/></button>
    <button ref={trigger} className="a3-visibility-toggle" aria-label="Видимость фигур" title="Видимость и выделение фигур"
      disabled={busy} aria-expanded={!!at} onClick={e=>{
        keyboard.current=e.detail===0;
        const r=e.currentTarget.getBoundingClientRect();
        const bar=e.currentTarget.closest('.a3-shelf')?.getBoundingClientRect();
        const top=(bar??r).bottom+6;
        place(at?undefined:{left:Math.max(6,Math.min(innerWidth-298,r.left-42)),top,maxHeight:innerHeight-top-6});
      }}><ToolIcon name="visibility"/></button>
    {at&&createPortal(<div className="a3-visibility" style={at} ref={panel} role="group" aria-label="Управление видимостью">
      <button disabled={busy||!hidden.length} onClick={run(()=>o.reveal())}>
        <ToolIcon name="reveal"/>Показать все<kbd aria-hidden="true">Ctrl ⇧ H</kbd></button>
      <button disabled={busy||!o.canHide} onClick={run(o.hide)}>
        <ToolIcon name="hideBody"/>Скрыть выбранное<kbd aria-hidden="true">Ctrl H</kbd></button>
      <button disabled={busy||!o.canHideOthers} onClick={run(o.hideOthers)} aria-keyshortcuts="Shift+H"
        title="Закреплённые фигуры останутся на поле" data-command-id="feature.objects">
        <ToolIcon name="fit"/>Скрыть остальные<kbd aria-hidden="true">⇧ H</kbd></button>
      <button disabled={busy||!o.canFade} onClick={run(o.transparent)}>
        <ToolIcon name="project"/>{o.allTransparent?'Убрать прозрачность':'Прозрачность'}<kbd aria-hidden="true">V</kbd></button>
      <strong>Выделение · {o.chosen.length}</strong>
      <button disabled={busy||!o.canInvert} onClick={run(o.invert)} aria-keyshortcuts="Shift+I">
        <ToolIcon name="invert"/>Обратить выбор<kbd aria-hidden="true">⇧ I</kbd></button>
      <button disabled={busy||!o.canSelectColor} onClick={run(o.byColor)} aria-keyshortcuts="Shift+C"
        title="Выберите одну одноцветную фигуру, у которой есть пара по цвету">
        <ToolIcon name="palette"/>Выбрать по цвету<kbd aria-hidden="true">⇧ C</kbd></button>
      <button disabled={busy||!o.canSelectShape} onClick={run(o.byShape)} aria-keyshortcuts="Shift+B"
        title="Выберите одну фигуру, у которой есть пара той же формы">
        <ToolIcon name="copy"/>Выбрать по форме<kbd aria-hidden="true">⇧ B</kbd></button>
      {hidden.length>0&&<strong>Скрытые фигуры · {hidden.length}</strong>}
      {hidden.map(c=><button key={c.id} disabled={busy} aria-label={'Показать · '+c.name} onClick={run(()=>o.reveal(c.id))}>
        <i style={{background:c.color}}/><span>{c.name}</span><ToolIcon name="reveal"/></button>)}
    </div>,document.body)}
  </>;
}
