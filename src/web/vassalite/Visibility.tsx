import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import type {Objects} from './useObjects';
import {ToolIcon} from './ToolIcon';
import './visibility.css';

export function Visibility({o,busy}:{o:Objects;busy:boolean}){
  const trigger=useRef<HTMLButtonElement>(null),panel=useRef<HTMLDivElement>(null);
  const [at,place]=useState<{top:number;left:number;maxHeight:number}>();
  const hidden=o.items.filter(c=>c.hidden);
  useEffect(()=>{
    if(!at)return;
    const close=()=>place(undefined);
    function outside(e:Event){
      const el=e.target as Node;
      if(!trigger.current?.contains(el)&&!panel.current?.contains(el))close();
    }
    function key(e:KeyboardEvent){
      if(e.key==='Escape'){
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
  const run=(action:()=>void)=>()=>{place(undefined);action();};
  return <>
    <button title="Показать скрытые формы · Ctrl+Shift+H" aria-label="Показать скрытые формы" data-command-id="feature.objects"
      disabled={busy||!hidden.length} onClick={()=>o.reveal()}><ToolIcon name="reveal"/></button>
    <button ref={trigger} className="a3-visibility-toggle" aria-label="Видимость фигур" title="Видимость фигур"
      disabled={busy} aria-expanded={!!at} onClick={e=>{
        const r=e.currentTarget.getBoundingClientRect();
        const bar=e.currentTarget.closest('.a3-shelf')?.getBoundingClientRect();
        const top=(bar??r).bottom+6;
        place(at?undefined:{left:Math.max(6,Math.min(innerWidth-298,r.left-42)),top,maxHeight:innerHeight-top-6});
      }}><ToolIcon name="visibility"/></button>
    {at&&createPortal(<div className="a3-visibility" style={at} ref={panel} role="group" aria-label="Управление видимостью">
      <button disabled={busy||!hidden.length} onClick={run(()=>o.reveal())}>
        <ToolIcon name="reveal"/>Показать все<kbd>Ctrl ⇧ H</kbd></button>
      <button disabled={busy||!o.allowed} onClick={run(o.hide)}>
        <ToolIcon name="hideBody"/>Скрыть выбранное<kbd>Ctrl H</kbd></button>
      <button disabled={busy||!o.allowed} onClick={run(o.transparent)}>
        <ToolIcon name="project"/>{o.chosen.length&&o.chosen.every(c=>c.transparent)?'Убрать прозрачность':'Прозрачность'}<kbd>V</kbd></button>
      {hidden.length>0&&<strong>Скрытые фигуры · {hidden.length}</strong>}
      {hidden.map(c=><button key={c.id} disabled={busy} aria-label={'Показать · '+c.name} onClick={run(()=>o.reveal(c.id))}>
        <i style={{background:c.color}}/><span>{c.name}</span><ToolIcon name="reveal"/></button>)}
    </div>,document.body)}
  </>;
}
