import { useContext, useLayoutEffect, useRef } from 'react';
import { LocalEditorContext } from './LocalEditorContext';
import { KIcon } from '../kompas/KompasIcon';
import { documentNames } from '../CadDocumentPresentation';
import './project-tabs.css';

export function ProjectTabs({create}:{create?:()=>void}={}) {
  const state=useContext(LocalEditorContext)?.session;
  const root=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    root.current?.querySelector('[aria-selected=true]')?.scrollIntoView({block:'nearest',inline:'nearest'});
  },[state?.active,state?.tabs.length]);
  if(!state)return null;
  return <div className="kd-documents" role="tablist" aria-label="Открытые документы" ref={root}>
    {state.tabs.map(t=><div key={t.id} className={t.id===state.active?'kd-tab kd-title k-doc-tab':'kd-tab'} data-document-dirty={t.dirty}>
      <button role="tab" onAuxClick={e=>{if(e.button===1)state.close(t.id);}}
        onKeyDown={e=>{
          const step=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0;
          if(step){e.preventDefault();state.focus(state.tabs[(state.tabs.indexOf(t)+step+state.tabs.length)%state.tabs.length]);}
        }} aria-selected={t.id===state.active} onClick={()=>state.focus(t)}
        title={documentNames[t.kind]+' · '+t.title} aria-label={t.title}>
        <KIcon name={t.kind==='part'?'part':t.kind==='text'?'textT':'linkdraw'} size={17}/>
        <strong className="k-doc-title">{t.title}{t.dirty?' *':''}</strong>
      </button>
      <button type="button" className="kd-tab-close" title="Закрыть документ" aria-label={'Закрыть '+t.title} onClick={()=>state.close(t.id)}>×</button>
    </div>)}
    {create&&<button className="kd-plus" type="button" aria-label="Создать документ в новой вкладке" title="Создать документ в новой вкладке" onClick={create}>＋</button>}
  </div>;
}
