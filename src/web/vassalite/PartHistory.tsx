import {useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {operationFields} from '../../contracts/operationFields';
import {objectsOf} from '../../contracts/objects';
import {SourceObjectsEditor} from '../SourceObjectsEditor';
import {OperationParameters} from '../OperationParameters';
import {BoxDimensions} from './BoxDimensions';
import {ProfileEditor} from './ProfileEditor';
import {profileLine} from './profileNodes';
import type {ShapeProps} from './ShapePanel';
import './partHistory.css';

function HistoryList(props:ShapeProps & {close():void;choose(id:string):void}){
  const {doc,close,choose}=props;
  const dialog=useRef<HTMLDialogElement>(null);
  useLayoutEffect(()=>{
    const node=dialog.current!;
    node.showModal();
    return ()=>node.close();
  },[]);
  const sources=objectsOf(doc);
  return <dialog ref={dialog} className="a3-history-sheet" aria-label="История построения"
    onCancel={e=>{e.preventDefault();if(!props.busy)close();}} onKeyDown={e=>e.stopPropagation()}>
    <header>История построения<button aria-label="Закрыть историю" disabled={props.busy} onClick={close}>×</button></header>
    <ol>{doc.features.map(f=>{
      const fields=operationFields(f,doc);
      const original=f.type==='objects'&&!f.suppressed&&sources?.length;
      const values=fields.map(v=>v.name+' '+v.value.toLocaleString('ru-RU',{maximumFractionDigits:5})+(v.angle?'°':' мм'));
      const label=<span>{original?'Исходные фигуры':f.name}
        <small>{f.suppressed?'Отключено':original?'Объектов · '+original:values.join(' · ')}</small></span>;
      return <li key={f.id}>{original||fields.length
        ? <button data-edit-operation={f.id} onClick={()=>choose(f.id)} disabled={props.busy}>{label}
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="m3 10 8-8 3 3-8 8-4 1zM9 4l3 3" fill="none" stroke="currentColor" strokeWidth="1.4"/>
            </svg></button>
        : label}</li>;
    })}</ol>
    {doc.sketches.some(s=>s.entities.some(profileLine))&&<><h3>Профили эскизов</h3>
      <ol>{doc.sketches.filter(s=>s.entities.some(profileLine)).map(s=><li key={s.id}>
        <button type="button" disabled={props.busy} data-profile={s.id} onClick={()=>choose(s.id)}>
          {s.name}<small>Изменить вершины</small>
        </button>
      </li>)}</ol></>}
    {doc.dimensions.some(d=>d.driving)&&<><h3>Размеры эскизов</h3><BoxDimensions {...props} sketchOnly/></>}
  </dialog>;
}

export function PartHistory(props:ShapeProps){
  const [dialog,open]=useState<string>();
  const feature=props.doc.features.find(f=>f.id===dialog);
  const sketch=props.doc.sketches.find(s=>s.id===dialog);
  const close=()=>open(undefined);
  return <>
    <button className="a3-history" aria-label="История построения" title="История построения"
      aria-haspopup="dialog" disabled={props.busy} onClick={()=>open('list')}>
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <path d="M3 9a7 7 0 1 1 1.5 5M3 4v5h5m2-3v4l3 2" strokeLinecap="round" strokeLinejoin="round"/>
      </svg><span>Операции</span></button>
    {dialog&&createPortal(sketch?<ProfileEditor {...props} sketch={sketch} close={close}/>:feature
      ? feature.type==='objects'?<SourceObjectsEditor app={props.app} part={props.doc} close={close}/>
        : <OperationParameters app={props.app} part={props.doc} feature={feature} close={close}/>
      : <HistoryList {...props} close={close} choose={open}/>,document.body)}
  </>;
}
