import { useContext, useLayoutEffect, useRef, type ReactNode } from 'react';
import { LocalEditorContext } from './LocalEditorContext';
import { KIcon } from '../kompas/KompasIcon';
import { documentNames } from '../CadDocumentPresentation';
import './project-tabs.css';

export function ProjectTabs({create,partIcon}:{create?:()=>void;partIcon?:ReactNode}={}) {
  const state=useContext(LocalEditorContext)?.session;
  const root=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    const strip=root.current;
    if(!strip)return;
    const reveal=()=>{
      const tab=strip.querySelector('[aria-selected=true]')?.parentElement;
      if(!tab)return;
      const rect=tab.getBoundingClientRect(), edge=strip.getBoundingClientRect();
      if(rect.left<edge.left || rect.width>edge.width)strip.scrollLeft+=rect.left-edge.left;
      else if(rect.right>edge.right)strip.scrollLeft+=rect.right-edge.right;
    };
    reveal();
    const observer=new ResizeObserver(reveal);
    observer.observe(strip);
    return ()=>observer.disconnect();
  },[state?.active,state?.tabs.length]);
  if(!state)return null;
  return <>
    {state.tabs.length>1 && <label className="kd-tab-picker" data-title={state.tabs.find(t=>t.id===state.active)?.title} title="Открытые документы">
      <span aria-hidden="true">{state.tabs.length} ▾</span>
      <select aria-label="Перейти к документу" value={state.active} onChange={e=>{
        const tab=state.tabs.find(t=>t.id===e.target.value);
        if(tab)state.focus(tab);
      }}>
        {state.tabs.map(t=><option value={t.id} key={t.id}>{documentNames[t.kind]} · {t.title}{t.dirty?' *':''}</option>)}
      </select>
    </label>}
    <div className="kd-documents" role="tablist" aria-label="Открытые документы" ref={root}>
    {state.tabs.map(t=><div key={t.id} className={t.id===state.active?'kd-tab kd-title k-doc-tab':'kd-tab'} data-document-dirty={t.dirty}>
      <button role="tab" onAuxClick={e=>{if(e.button===1)state.close(t.id);}}
        onKeyDown={e=>{
          const step=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0;
          if(step){e.preventDefault();state.focus(state.tabs[(state.tabs.indexOf(t)+step+state.tabs.length)%state.tabs.length]);}
        }} aria-selected={t.id===state.active} onClick={()=>state.focus(t)}
        title={documentNames[t.kind]+' · '+t.title} aria-label={t.title}>
        {t.kind==='part'&&partIcon ? partIcon : <KIcon name={t.kind==='part'?'part':t.kind==='text'?'textT':'linkdraw'} size={17}/>}
        <strong className="k-doc-title">{t.title}{t.dirty?' *':''}</strong>
      </button>
      <button type="button" className="kd-tab-close" title="Закрыть документ" aria-label={'Закрыть '+t.title} onClick={()=>state.close(t.id)}>×</button>
    </div>)}
    {create&&<button className="kd-plus" type="button" aria-label="Создать документ в новой вкладке" title="Создать документ в новой вкладке" onClick={create}>＋</button>}
    </div>
  </>;
}
