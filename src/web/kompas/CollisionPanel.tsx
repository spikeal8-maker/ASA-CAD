import {useLayoutEffect,useRef,useState} from 'react';
import type {CadAssemblyDocument} from '../../contracts/document';
import {lengthName,travelUnit,type CheckResponse,type Inspection} from '../../contracts/assemblyInspection';
import {availableDrives} from '../../application/InspectionPositions';
import {reportCadFailure} from '../../browser/LabDiagnostics';
import {assemblyKey} from '../viewport/DocumentCard';
import {CollisionResults} from './CollisionResults';
import type {JointPreview} from './AssemblyView';
import {labels,types} from './JointFields';
import './collisions.css';

type Props={doc:CadAssemblyDocument;preview:(p?:JointPreview)=>void;disabled:boolean};
const number=(s:string)=>s.trim()?Number(s.replace(',','.')):NaN;
export function CollisionPanel(props:Props){
  const [open,toggle]=useState(false);
  return <section className="kd-contacts">
    <button className="kd-check-title" aria-expanded={open} type="button" onClick={()=>toggle(!open)}>
      <svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true">
        <g fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="2" y="3" width="13" height="13" rx="1"/><circle cx="15" cy="14" r="8"/></g>
        <path d="M7.3 16A8 8 0 0 1 15 6V16Z" fill="#db643a"/>
      </svg>Проверка столкновений<span aria-hidden="true">{open?'−':'+'}</span>
    </button>
    {/* Components may be moved in place. Never render old occurrence indexes
        against a new pose or a different set of joint limits. */}
    {open&&<Check key={JSON.stringify([assemblyKey(props.doc),props.doc.units,props.doc.mates])} {...props}/>}
  </section>;
}
function Check({doc,preview,disabled}:Props){
  const drives=availableDrives(doc);
  const [key,select]=useState(''),[from,start]=useState('0'),[to,end]=useState('90');
  const [steps,divide]=useState('24'),[margin,set]=useState('0'),[hidden,include]=useState(true);
  const [result,display]=useState<Inspection>(),[error,warn]=useState('');
  const [progress,report]=useState<number>();
  const current=useRef<Worker>();
  function stop(){current.current?.terminate();current.current=undefined;}
  function clear(){stop();report(undefined);display(undefined);warn('');}
  useLayoutEffect(()=>stop,[]);
  const drive=key?drives[Number(key)]:undefined;
  const item=(id:string)=>doc.occurrences.findIndex(o=>o.id===id)+1;
  const busy=progress!==undefined;
  const unit=drive?travelUnit(doc,drive.axis):lengthName[doc.units];
  function run(){
    clear();
    const travel=drive?{id:drive.joint.id,axis:drive.axis,steps:number(steps),from:number(from),to:number(to)}:undefined;
    const clearance=number(margin);
    if(!(clearance>=0&&Number.isFinite(clearance)))return warn('Проверьте величину зазора');
    if(travel&&(!Number.isInteger(travel.steps)||travel.steps<1||travel.steps>360||
      !Number.isFinite(travel.from)||!Number.isFinite(travel.to)||travel.from===travel.to))
      return warn('Укажите разные границы и от 1 до 360 интервалов');
    function fail(){
      clear();reportCadFailure('runtime');warn('Расчёт прерван. Проверьте геометрию и повторите.');
    }
    try{
      const worker=new Worker(new URL('../../browser/AssemblyInspectionWorker.ts',import.meta.url));
      current.current=worker;report(0);
      const fault=()=>{if(current.current===worker)fail();};
      worker.onerror=fault;worker.onmessageerror=fault;
      worker.onmessage=({data}:MessageEvent<CheckResponse>)=>{
        if(current.current!==worker)return;
        if('progress' in data)return report(data.progress);
        clear();
        if('error' in data)warn(data.error);
        else display(data.result);
      };
      worker.postMessage({assembly:doc,options:{clearance,travel,includeHidden:hidden}});
    }catch{fail();}
  }
  return <div className="kd-check-form">
    <label>Проверить<select value={key} onChange={e=>{
      const v=e.target.value;clear();select(v);
      if(v){
        const {axis,current,limits}=drives[Number(v)];
        start(String(limits?.[0]??current));
        end(String(limits?.[1]??(current+(axis==='side'||axis==='distance'?10:90))));
      }
    }}>
      <option value="">Текущее положение</option>
      {drives.map(({axis,joint},i)=><option value={i} key={joint.id+axis}>
        {types[joint.parameters.kind]} {joint.occurrenceIds.map(item).join(' → ')} · {labels[axis].split(',')[0]}
      </option>)}
    </select></label>
    {drive&&<div className="kd-check-range">
      <label>От, {unit}<input inputMode="decimal" value={from} onChange={e=>{clear();start(e.target.value);}}/></label>
      <label>До, {unit}<input inputMode="decimal" value={to} onChange={e=>{clear();end(e.target.value);}}/></label>
      <label>Интервалы<input inputMode="numeric" value={steps} onChange={e=>{clear();divide(e.target.value);}}/></label>
    </div>}
    <label>Зазор до, {lengthName[doc.units]}<input inputMode="decimal" value={margin} onChange={e=>{clear();set(e.target.value);}}/></label>
    <label><input type="checkbox" checked={hidden} onChange={e=>{clear();include(e.target.checked);}}/>Учитывать скрытые детали</label>
    <div className="kd-contact-nav">
      <button type="button" onClick={busy?clear:run} disabled={disabled&&!busy}>{busy?'Остановить':'Рассчитать'}</button>
      {busy&&<progress aria-label="Расчёт столкновений" max={100} value={progress}/>}
      {result&&<button type="button" onClick={clear}>К исходному виду</button>}
    </div>
    {error&&<div role="alert">{error}</div>}
    {result&&<CollisionResults {...{doc,preview,result,unit}}/>}
  </div>;
}
