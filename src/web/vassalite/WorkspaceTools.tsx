import { useUiScaleSettingsOpen } from '../UiScaleSettings';
import { useEffect, useState } from 'react';
import { ToolIcon } from './ToolIcon';
import type { Objects } from './useObjects';

export function Notes({o}:{o:Objects}){
  const [open,toggle]=useState(false);
  const [text,set]=useState('');
  useEffect(()=>set(o.one?.note??''),[o.one]);
  return <>
    <button type="button" aria-label="Примечания" title="Примечания" aria-pressed={open} onClick={()=>toggle(!open)}>
      <ToolIcon name="note"/></button>
    {open&&<div className="a3-mat a3-notes">
      <div><strong>Примечания</strong><button title="Закрыть" onClick={()=>toggle(false)}><ToolIcon name="close"/></button></div>
      {o.items.filter(i=>i.note).map(item=><button key={item.id} onClick={()=>{o.pick();o.open(false);o.pick(item.id);toggle(false);}}>
        <b>{item.name}</b> · {item.note}</button>)}
      {o.one?<><label>{o.one.name}<textarea aria-label="Примечание к объекту" maxLength={500}
        value={text} onChange={e=>set(e.target.value)}/></label>
        <button disabled={!o.allowed} onClick={()=>{o.annotate(text);toggle(false);}}>Сохранить примечание</button></>:
        <p>Выберите один объект на поле.</p>}
    </div>}
  </>;
}

export function AccountTools({local,share}:{local:boolean;share:()=>void}){
  const [open,toggle]=useState(false);
  const settings=useUiScaleSettingsOpen();
  return <>
    <button className="a3-invite" title="Пригласить с копией проекта" aria-label="Пригласить с копией проекта" onClick={share}>
      <ToolIcon name="invite"/></button>
    <button className="a3-profile" aria-label="Профиль" title="Профиль" onClick={()=>toggle(!open)}><ToolIcon name="user"/></button>
    {open&&<div className="a3-mat a3-account"><strong>{local?'Локальный проект':'Проект ASA Lab'}</strong>
      <p>{local?'Проекты сохраняются в этом браузере.':'Управление доступом выполняется в ASA Lab.'}</p>
      <button onClick={()=>{toggle(false);settings();}}>Настройки интерфейса</button>
      <button onClick={share}>Поделиться копией</button>
      <button onClick={()=>toggle(false)}>Закрыть</button></div>}
  </>;
}
export function Share({data,title,close,download}:{data:string;title:string;close():void;download():void}){
  const [note,notify]=useState('');
  const file=new File([data],title+'.asa-cad.json',{type:'application/json'});
  const share=navigator.canShare?.({files:[file]});
  return <div className="a3-mat a3-share" role="dialog" aria-label="Поделиться копией">
    <div><strong>Поделиться копией</strong><button onClick={close} aria-label="Закрыть отправку"><ToolIcon name="close"/></button></div>
    <p>Получатель сможет открыть файл в ASA CAD и редактировать свою копию. Совместное редактирование недоступно.</p>
    {share&&<button onClick={()=>navigator.share({files:[file],title}).then(close,()=>notify('Отправка отменена'))}>Выбрать получателя</button>}
    <button onClick={()=>{download();close();}}>Скачать файл для отправки</button>
    <button onClick={()=>(navigator.clipboard?.writeText(data)??Promise.reject()).then(()=>notify('Скопировано содержимое файла'),()=>notify('Скачайте файл для отправки'))}>Копировать данные проекта</button>
    {note&&<small>{note}</small>}
  </div>;
}
export function Feedback({value}:{value:string}){
  const [message,set]=useState(value);
  useEffect(()=>{set(value);const timer=setTimeout(()=>set(''),3300);return ()=>clearTimeout(timer);},[value]);
  return <span className="a3-feedback" role="status">{message}</span>;
}
