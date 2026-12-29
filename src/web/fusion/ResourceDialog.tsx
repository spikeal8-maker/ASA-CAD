import React,{useEffect,useState} from 'react';
import {resources} from './Resources';
import type {CadApplication} from '../../contracts/application';
import type {CadPartDocument} from '../../contracts/document';
import {stepExchange} from '../exchange/StepExchange';
import {BodyImportDialog} from '../exchange/BodyImportDialog';

type Props={tool:string;app:CadApplication;part:CadPartDocument;close():void;fit():void};
export function ResourceDialog({tool,app,part,close,fit}:Props){
  const [title,url,importable]=resources[tool];
  const [snapshot,select]=useState('');
  const ready=app.getCommandAvailability('feature.objects');
  useEffect(()=>{
    if(snapshot)return;
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')close();};
    window.addEventListener('keydown',escape);
    return ()=>window.removeEventListener('keydown',escape);
  },[snapshot,close]);
  if(snapshot)return <BodyImportDialog target={{part,app,snapshot,step:stepExchange()}} fit={fit} close={close}/>;
  return <section className="cad-construction" role="dialog" aria-label={title}>
    <header><strong>{title}</strong><button type="button" aria-label="Закрыть" onClick={close}>×</button></header>
    <div className="construct-fields">
      <a href={url} rel="noreferrer noopener" target="_blank">{importable?'Выбрать деталь':'Открыть на сайте Autodesk'} ↗</a>
      {importable?<><span>Скачайте модель из каталога, затем выберите файл STEP, STL или OBJ.</span>
        <button type="button" disabled={!ready.enabled} onClick={()=>select(JSON.stringify(part))}>Вставить файл в деталь</button>
        {!ready.enabled&&<small>{ready.reason}</small>}</>:
        <span>Справочные материалы оригинального Fusion. Установка надстроек Autodesk в ASA-CAD недоступна.</span>}
      <small>Внешний сайт откроется в новой вкладке. Модель не передаётся.</small>
    </div>
  </section>;
}
