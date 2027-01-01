import {useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {operationFields} from '../../contracts/operationFields';
import {curvesOf} from '../../application/LegacyCurveControls';
import {profileSources} from '../../application/commands/StretchRoundProfile';
import {fieldText} from '../history/FieldGroup';
import {useStepManager} from '../history/StepManager';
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
  const {manager,open}=useStepManager({app:props.app,part:doc,busy:props.busy});
  const sources=objectsOf(doc);
  const profiles=doc.sketches.flatMap(s=>{
    const lines=s.entities.some(profileLine),rounds=profileSources(s);
    if(!lines&&!rounds.length)return [];
    const curves=curvesOf(s,doc);
    return [{s,labels:[curves.some(c=>c.mode==='sketch.spline'||c.mode==='sketch.controlSpline')&&'Сплайны',
      curves.some(c=>c.mode==='sketch.ellipse')&&'Эллипсы',
      curves.some(c=>c.mode==='sketch.conic')&&'Коники',!curves.length&&lines&&'Вершины',rounds.some(e=>e.type==='circle')&&'Окружности',
      rounds.some(e=>e.type==='arc')&&'Дуги'].filter(Boolean).join(' · ')}];
  });
  return <dialog ref={dialog} className="a3-history-sheet" aria-label="История построения"
    onCancel={e=>{e.preventDefault();if(!props.busy)close();}} onKeyDown={e=>e.stopPropagation()}>
    <header>История построения<button aria-label="Закрыть историю" disabled={props.busy} onClick={close}>×</button></header>
    {manager}
    <ol>{doc.features.map(f=>{
      const fields=operationFields(f,doc);
      const original=f.type==='objects'&&!f.suppressed&&sources?.length;
      const values=fields.slice(0,3).map(v=>fieldText(v,doc.units));
      const label=<span>{original&&f.name==='Объекты ASA 3D'?'Исходные фигуры':f.name}
        <small>{f.suppressed?'Отключено':original?'Объектов · '+original:values.join(' · ')}</small></span>;
      return <li key={f.id} onContextMenu={e=>{
        if(!props.busy){e.preventDefault();open(f.id);}
      }}>{original||fields.length
        ? <button data-edit-operation={f.id} onClick={()=>choose(f.id)} disabled={props.busy}>{label}
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="m3 10 8-8 3 3-8 8-4 1zM9 4l3 3" fill="none" stroke="currentColor" strokeWidth="1.4"/>
            </svg></button>
        : <button disabled={props.busy} onClick={()=>open(f.id)}>{label}<span aria-hidden="true">›</span></button>}</li>;
    })}</ol>
    {!!profiles.length&&<><h3>Профили эскизов</h3>
      <ol>{profiles.map(({s,labels})=><li key={s.id}>
        <button type="button" disabled={props.busy} data-profile={s.id} onClick={()=>choose(s.id)}>
          {s.name}<small>{labels}</small>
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
