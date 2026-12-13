import { useContext, useLayoutEffect, useRef, useState } from 'react';
import { serializeCadDocument } from '../../../contracts/document';
import { validateDraft, type DraftDocument } from '../../../contracts/drafting';
import { migrateCadDocument } from '../../../contracts/migrations';
import { LocalEditorContext } from '../../launcher/LocalEditorContext';
import type { DraftController } from './useDraftCommands';
import { readDxf,writeDxf } from './dxf';

type Operation='saveAs'|'import'|'download'|'dxf'|'help';
function download(name:string,data:string,type:string) {
  const blob=new Blob([data],{type}), link=document.createElement('a');
  link.href=URL.createObjectURL(blob);link.download=name.replace(/[\\/:*?"<>|]/g,'_');
  link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
export function useDrawingFiles(doc:DraftDocument,c:DraftController) {
  const local=useContext(LocalEditorContext)?.session;
  const [op,show]=useState<Operation>();
  const [error,warn]=useState(''), [title,set]=useState('');
  const [incoming,load]=useState<DraftDocument>(), [note,report]=useState('');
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
    return prepare(()=>{warn('');load(undefined);report('');set((doc.title+(o==='saveAs'?' — копия':'')).slice(0,120));show(o);});
  }
  const attempt=async(fn:()=>Promise<void>|void)=>{
    try{warn('');await fn();}catch(e){warn(e instanceof Error?e.message:String(e));}
  };
  const id=useRef(0);
  async function read(file:File) {
    const token=++id.current;
    load(undefined);report('');
    if(file.size>5*1024*1024)throw Error('Размер файла превышает 5 МБ');
    const data=await file.text();
    if(token!==id.current)return;
    if(/\.dxf$/i.test(file.name)) {
      const result=readDxf(data,file.name.slice(0,-4));
      report('Геометрия откроется во фрагменте на одном слое. Объектов '+result.doc.entities.length+
        (result.skipped.length?' · Пропущены '+result.skipped.join(', '):''));
      set(result.doc.title.slice(0,120));load(result.doc);
    }else{
      const dataDoc=migrateCadDocument(data);
      if(dataDoc.kind!=='drawing' && dataDoc.kind!=='fragment')throw Error('Выберите чертёж или фрагмент ASA-CAD');
      validateDraft(dataDoc);
      set(dataDoc.title.slice(0,120));load(dataDoc);
      report(dataDoc.kind==='drawing'?'Чертёж · листов '+dataDoc.sheets.length:'Фрагмент · объектов '+dataDoc.entities.length);
    }
  }
  const submit=()=>attempt(async()=>{
    const name=title.trim();
    if(op==='import'&&incoming&&local){close();await local.copy(incoming,name,true).catch(e=>{show('import');throw e;});return;}
    if(op==='saveAs'&&local)await local.copy(doc,name,false);
    else if(op==='dxf')download(name+'.dxf',writeDxf(c.list).text,'application/dxf');
    else if(op==='download'||op==='saveAs')download(name+'.asa-cad.json',serializeCadDocument({...doc,title:name}),'application/json');
    close();
  });
  const commands={
    'draft.download':{execute:()=>start('download')},'draft.dxf':{execute:()=>start('dxf')},
    'draft.saveAs':{execute:()=>start('saveAs')},'draft.import':{enabled:!!local,execute:()=>start('import')},
    'draft.help':{execute:()=>start('help')},
  };
  const titles={download:'Скачать файл ASA-CAD',import:'Импорт файла',saveAs:'Сохранить как',dxf:'Экспорт DXF',help:'Работа с чертежом'};
  return {commands,prepare,dialog:op && <dialog className="kd-stamp-dialog kd-file" ref={dialog} onCancel={close} aria-label={titles[op]}>
    <header><strong>{titles[op]}</strong><button onClick={close} aria-label="Закрыть">×</button></header>
    {op==='help'?<article>
      <p>Построения выполняются в миллиметрах. Выберите команду, затем укажите точки мышью или введите координаты на панели параметров.</p>
      <p>Щёлкните по объекту для изменения. Дважды щёлкните по графе рамки для заполнения основной надписи.</p>
      <p>Колесо — масштаб, средняя кнопка — сдвиг, F7 — сетка, F8 — ортогональность, Alt — без привязок, Esc — отмена команды.</p>
      <p>Ctrl+S — сохранить в проекте. Для переноса используйте файл ASA-CAD. Файл печати содержит активный лист.</p>
    </article>:<>
      {op==='import'&&<label>Чертёж ASA-CAD или текстовый DXF<input type="file" accept=".json,.dxf" onChange={e=>{
        const file=e.target.files?.[0]; if(file)void attempt(()=>read(file));}}/></label>}
      <label>Имя {op==='import'||op==='saveAs'?'проекта':'файла'}<input value={title} maxLength={120} onChange={e=>set(e.target.value)}/></label>
      <p>{op==='dxf'?'DXF R12 · 1:1, мм. Только линии, полилинии, точки, окружности и дуги видимых слоёв. Без оформления, размеров, эллипсов и штриховки.':
        op==='import'?'Оригинал сохранится. Создаётся новый проект. '+note:
        op==='saveAs'&&local?'Копия появится в соседней вкладке в этом браузере. Исходный проект останется открытым.':
        'Все листы, слои, размеры и штамп в одном файле .asa-cad.json. Место загрузки задаёт браузер.'}</p>
      {error&&<p role="alert">{error}</p>}
      <footer>{op==='saveAs'&&local && <button onClick={()=>show('download')}>Скачать на компьютер</button>}
        <button onClick={close}>Отмена</button>
        <button className="kd-accept" disabled={!title.trim()||op==='import'&&!incoming} onClick={submit}>
          {op==='saveAs'&&local?'Создать копию':op==='import'?'Открыть в новой вкладке':'Скачать'}</button>
      </footer>
    </>}
  </dialog>};
}
