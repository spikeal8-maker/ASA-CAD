import { download } from '../../launcher/downloadFile';
export { download } from '../../launcher/downloadFile';
import { useContext, useLayoutEffect, useRef, useState } from 'react';
import { serializeCadDocument } from '../../../contracts/document';
import type { DraftDocument } from '../../../contracts/drafting';
import { openDraft, type ImportedProject } from '../../launcher/openDraft';
import { LocalEditorContext } from '../../launcher/LocalEditorContext';
import { useLabCopy } from '../../launcher/useLabCopy';
import { LabMode } from '../../launcher/LabMode';
import type { DraftController } from './useDraftCommands';
import { writeDxf } from './dxf';

type NativePicker={showSaveFilePicker?:(options:{suggestedName:string})=>Promise<FileSystemFileHandle>};
const hasPicker=typeof (window as NativePicker).showSaveFilePicker==='function';
type Operation='saveAs'|'import'|'download'|'dxf'|'help';
export function useDrawingFiles(doc:DraftDocument,c:DraftController) {
  const local=useContext(LocalEditorContext)?.session;
  const lab=useContext(LabMode),copy=useLabCopy();
  const [busy,setBusy]=useState(false);
  const [op,show]=useState<Operation>();
  const [error,warn]=useState(''), [title,set]=useState('');
  const [incoming,load]=useState<ImportedProject>(), [note,report]=useState('');
  const dialog=useRef<HTMLDialogElement>(null);
  const close=()=>show(undefined);
  useLayoutEffect(()=>{
    if(!op)return;
    const el=dialog.current!;el.showModal();return ()=>el.close();
  },[op]);
  async function prepare(action:()=>void) {
    const pending=local?.pending.current;
    if(pending&&!await pending.apply())return;
    if(pending)requestAnimationFrame(action);else action();
  }
  function start(o:Operation) {
    return prepare(()=>{warn('');load(undefined);report('');set(((lab?.title??doc.title)+(o==='saveAs'?' — копия':'')).slice(0,120));show(o);});
  }
  const attempt=async(fn:()=>Promise<void>|void)=>{
    try{warn('');await fn();}catch(e){warn(e instanceof Error?e.message:String(e));}
  };
  const id=useRef(0);
  async function read(file:File) {
    const token=++id.current;
    load(undefined);report('');
    const {doc:next,note}=await openDraft(file);
    if(token!==id.current)return;
    set(next.title.slice(0,120));load(next);
    report(copy&&next.kind==='fragment'?'Объекты фрагмента откроются на новом листе чертежа.':note);
  }
  const dxfText=()=>writeDxf(doc.kind==='drawing'?c.sheet.entities:doc.entities,c.layers,c.sheet?.scale??1).text;
  const toDisk=()=>attempt(async()=>{
    const dxf=op==='dxf',name=title.trim();
    const data=dxf?dxfText():serializeCadDocument({...doc,title:name});
    try{
      const handle=await (window as NativePicker).showSaveFilePicker!({suggestedName:name+(dxf?'.dxf':'.asa-cad.json')});
      const stream=await handle.createWritable();
      try{await stream.write(data);await stream.close();}
      catch(e){await stream.abort().catch(()=>{});throw e;}
      close();
    }catch(e){if((e as Error).name!=='AbortError')throw e;}
  });
  const submit=()=>attempt(async()=>{
    const name=title.trim();
    if(copy&&(op==='import'||op==='saveAs')){
      if(busy)return;
      const input=op==='import'?incoming:doc;
      if(!input)return;
      setBusy(true);
      try{await copy(input,name,op==='import');close();}
      finally{setBusy(false);}
      return;
    }
    if(op==='import'&&incoming&&local){close();await local.copy(incoming,name,true).catch(e=>{show('import');throw e;});return;}
    if(op==='saveAs'&&local)await local.copy(doc,name,false);
    else if(op==='dxf')download(name+'.dxf',dxfText(),'application/dxf');
    else if(op==='download'||op==='saveAs')download(name+'.asa-cad.json',serializeCadDocument({...doc,title:name}),'application/json');
    close();
  });
  const commands={
    'draft.download':{execute:()=>start('download')},'draft.dxf':{execute:()=>start('dxf')},
    'draft.saveAs':{execute:()=>start('saveAs')},'draft.import':{enabled:!!local||!!copy,execute:()=>start('import')},
    'draft.help':{execute:()=>start('help')},
  };
  const titles={download:'Скачать файл ASA-CAD',import:'Импорт файла',saveAs:'Сохранить как',dxf:'Экспорт DXF',help:'Работа с чертежом'};
  return {commands,prepare,dialog:op && <dialog className="kd-stamp-dialog kd-file" ref={dialog} onCancel={e=>{if(busy)e.preventDefault();else close();}} aria-label={titles[op]}>
    <header><strong>{titles[op]}</strong><button disabled={busy} onClick={close} aria-label="Закрыть">×</button></header>
    {op==='help'?<article>
      <p>Построения выполняются в миллиметрах. Выберите команду, затем укажите точки мышью или введите координаты на панели параметров.</p>
      <p>Щёлкните по объекту для изменения. Дважды щёлкните по графе рамки для заполнения основной надписи.</p>
      <p>Колесо — масштаб, средняя кнопка — сдвиг, F7 — сетка, F8 — ортогональность, Alt — без привязок, Esc — отмена команды.</p>
      <p>Ctrl+S — сохранить в проекте. Для переноса используйте файл ASA-CAD. Файл печати содержит активный лист.</p>
    </article>:<>
      {op==='import'&&<label>Деталь, чертёж ASA-CAD или текстовый DXF<input type="file" disabled={busy} accept=".json,.dxf" onChange={e=>{
        const file=e.target.files?.[0]; if(file)void attempt(()=>read(file));}}/></label>}
      <label>Имя {op==='import'||op==='saveAs'?'проекта':'файла'}<input disabled={busy} value={title} maxLength={120} onChange={e=>set(e.target.value)}/></label>
      <p>{op==='dxf'?'DXF 2007 · 1:1, мм. Активный лист со слоями, надписями, размерами и штриховкой. Рамка, штамп и история остаются в проекте.':
        op==='import'?'Оригинал сохранится. Создаётся новый проект. '+note:
        op==='saveAs'&&copy?'Копия появится в личных проектах ASA Lab. Текущий проект останется открытым.':
        op==='saveAs'&&local?'Копия появится в соседней вкладке в этом браузере. Исходный проект останется открытым.':
        'Все листы, слои, размеры и штамп в одном файле .asa-cad.json. Место загрузки задаёт браузер.'}</p>
      {error&&<p role="alert">{error}</p>}
      <footer>{op==='saveAs'&&(local||copy) && <button disabled={busy} onClick={()=>show('download')}>Скачать на компьютер</button>}
        {hasPicker&&(op==='download'||op==='dxf'||op==='saveAs')&&<button disabled={busy||!title.trim()} onClick={toDisk}>Выбрать папку…</button>}
        <button disabled={busy} onClick={close}>Отмена</button>
        <button className="kd-accept" disabled={busy||!title.trim()||op==='import'&&!incoming} onClick={submit}>
          {busy?'Сохранение…':op==='saveAs'&&(local||copy)?'Создать копию':op==='import'?(copy?'Создать в ASA Lab':'Открыть в новой вкладке'):'Скачать'}</button>
      </footer>
    </>}
  </dialog>};
}
