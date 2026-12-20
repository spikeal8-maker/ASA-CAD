import {createContext,type ReactNode,useContext,useLayoutEffect,useRef,useState} from 'react';
import type {LocalCadProjects} from '../../host/LocalCadProjects';
import {LocalEditorContext} from './LocalEditorContext';
import './association.css';

export type LinkMessage={text:string;error?:boolean};
const LinkedSheet = createContext<(() => void) | null>(null);
export function SheetLink() {
  const show = useContext(LinkedSheet);
  return show && <button type="button" title="Связь с чертежом" onClick={show}>↗ Чертёж</button>;
}
export function PartAssociation({catalog,id,message,dismiss,children}:{
  children:ReactNode;
  catalog:LocalCadProjects;id:string;message?:LinkMessage;dismiss:()=>void;
}){
  const local=useContext(LocalEditorContext);
  const ref=useRef<HTMLDialogElement>(null);
  const [link,set]=useState(()=>catalog.link(id)),[open,show]=useState(false),[error,warn]=useState('');
  useLayoutEffect(()=>{if(message)set(catalog.link(id));},[message,id,catalog]);
  useLayoutEffect(()=>{
    if(!open)return;
    const dialog=ref.current!;dialog.showModal();return ()=>dialog.close();
  },[open]);
  function disconnect(){
    try{
      if(link)catalog.links.unlink(id,link);
      show(false);set(undefined);dismiss();
    }catch(e){warn((e as Error).message);}
  }
  const doc=link&&open?local?.projects().find(d=>d.id===link.source):undefined;
  const inline = local?.session.mode === 'vassalite';
  return <>
    <LinkedSheet.Provider value={link && inline ? ()=>show(true) : null}>{children}</LinkedSheet.Provider>
    {message&&<div className="asa-link-report" role={message.error?'alert':'status'}>{message.text}
      <button onClick={dismiss} aria-label="Закрыть сообщение о связи">×</button></div>}
    {link&&!inline&&<button className="asa-link-button" onClick={()=>show(true)} title="Связь с чертежом">↗ Чертёж</button>}
    {open&&link&&<dialog ref={ref} className="launcher-project-dialog asa-link-dialog" onCancel={()=>show(false)}>
      <h2>Связь с чертежом</h2>
      <strong>{doc?.title??'Источник недоступен'} · ревизия {link.revision}</strong>
      <p>{link.recipe.kind==='views'?'По проекциям':'Выдавливание · '+link.recipe.options.distance+' мм'}</p>
      {doc&&doc.revision!==link.revision&&<p role="alert">Чертёж изменён. Деталь отстаёт от источника.</p>}
      <p>При сохранении чертежа деталь перестраивается. Сохранение ручных изменений детали отключает связь. Разрыв связи оставит оба проекта в браузере.</p>
      {error&&<p role="alert">{error}</p>}
      <footer><button onClick={()=>show(false)}>Закрыть</button><button onClick={disconnect}>Разорвать связь</button>
        {doc&&<button className="primary" onClick={()=>{show(false);local?.session.focus({...doc,dirty:false});}}>Открыть чертёж</button>}
      </footer>
    </dialog>}
  </>;
}
