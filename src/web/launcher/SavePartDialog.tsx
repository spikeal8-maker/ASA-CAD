import {useContext,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {serializeCadDocument,type CadPartDocument} from '../../contracts/document';
import {LocalEditorContext} from './LocalEditorContext';
import {download} from './downloadFile';
import {useLabCopy} from './useLabCopy';
import {LabMode} from './LabMode';

export default function SavePartDialog({doc,close}:{doc:CadPartDocument;close():void}) {
  const local=useContext(LocalEditorContext)?.session;
  const lab=useContext(LabMode);
  const copy=useLabCopy();
  const ref=useRef<HTMLDialogElement>(null);
  const [title,setTitle]=useState(local||copy?(lab?.title??doc.title).slice(0,112)+' — копия':doc.title);
  const [error,warn]=useState('');
  const [busy,wait]=useState(false);
  const name=title.trim();
  useLayoutEffect(()=>{
    const dialog=ref.current!;
    dialog.showModal();
    dialog.querySelector('input')?.select();
    return ()=>dialog.close();
  },[]);
  async function save(file:boolean) {
    if(busy||!name)return;
    wait(true);
    try{
      if(copy&&!file)await copy(doc,name,false);
      else if(local&&!file)await local.copy(doc,name,false);
      else download(name+'.asa-cad.json',serializeCadDocument({...doc,title:name}),'application/json');
      close();
    }catch(e){
      wait(false);
      warn(e instanceof Error?e.message:'Не удалось сохранить копию');
    }
  }
  return createPortal(<dialog ref={ref} aria-labelledby="save-part-heading" className="new-document-dialog launcher-project-dialog"
    onCancel={event=>{event.preventDefault();if(!busy)close();}} onKeyDown={event=>event.stopPropagation()} onKeyUp={event=>event.stopPropagation()}>
    <form onSubmit={event=>{event.preventDefault();void save(!local&&!copy);}}>
      <h2 id="save-part-heading">Сохранить как</h2>
      <label>Название детали<input value={title} maxLength={120} onChange={e=>setTitle(e.target.value)} required/></label>
      <p>{copy?'Копия появится в личных проектах ASA Lab. Текущий проект останется открытым.':
        local?'Копия появится в соседней вкладке. Она сохранит геометрию и операции без связи с исходным чертежом.':
        'Браузер скачает деталь с историей построения в формате ASA-CAD. Проект в ASA Lab останется без изменений.'}</p>
      {error&&<p role="alert">{error}</p>}
      <footer style={{flexWrap:'wrap'}}>
        <button type="button" disabled={busy} onClick={close}>Отмена</button>
        {(local||copy)&&<button type="button" disabled={!name||busy} onClick={()=>void save(true)}>Скачать файл</button>}
        <button className="primary" disabled={!name||busy}>{local||copy?'Создать копию':'Скачать файл'}</button>
      </footer>
    </form>
  </dialog>,document.body);
}
