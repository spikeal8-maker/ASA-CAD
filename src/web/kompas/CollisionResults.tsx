import {useEffect,useLayoutEffect,useState} from 'react';
import {lengthName,severity,type Inspection} from '../../contracts/assemblyInspection';
import type {CadAssemblyDocument} from '../../contracts/document';
import type {JointPreview} from './AssemblyView';

const format=(v:number)=>Number(v.toPrecision(7)).toString().replace('.',',');
type Props={result:Inspection;unit:string;doc:CadAssemblyDocument;preview:(p?:JointPreview)=>void};
export function CollisionResults({doc,result,unit,preview}:Props){
  const {frames,count}=result;
  const length=lengthName[doc.units];
  const hits=frames.filter(f=>f.pairs.some(p=>p.volume>0));
  const hinge=result.hinge;
  const stationary=new Set(hinge?.stationary);
  const match=frames.map(f=>f.pairs.findIndex(p=>severity(p)>1&&
    (p.a===hinge?.arm&&stationary.has(p.b)||p.b===hinge?.arm&&stationary.has(p.a))));
  const contact=match.findIndex(pair=>pair>=0);
  const first=hits[0]??frames.find(f=>f.pairs.length)??frames[0];
  const [index,show]=useState(frames.indexOf(first)),[pair,focus]=useState(0);
  const [playing,play]=useState(false);
  const frame=frames[index],active=frame.pairs[pair];
  const name=(i:number)=>{const o=doc.occurrences[i];return (i+1)+'. '+o.name+(o.visible?'':' (скрыта)');};
  function jump(i:number){show(i);focus(0);play(false);}
  useEffect(()=>{
    if(!playing)return;
    const timer=setInterval(()=>{
      focus(0);show(i=>(i+1)%frames.length);
    },Math.max(80,Math.min(500,4000/frames.length)));
    return ()=>clearInterval(timer);
  },[playing,frames.length]);
  const position=frame.at===undefined?'Сборка':format(frame.at)+' '+unit;
  useLayoutEffect(()=>{
    const label=!active?'Свободно':active.volume>0?'Пересечение '+format(active.volume)+' '+length+'³':
      severity(active)===2?'Касание':'Зазор '+format(active.gap)+' '+length;
    preview({poses:frame.poses,highlight:active?[active.a,active.b]:undefined,label:position+' · '+label});
    return ()=>preview();
  },[active,frame,length,position,preview]);
  const moving=frames.length>1;
  return <div className="kd-contact-results" data-position={frame.at}>
    <strong role="status">{hits.length?(moving?'Пересечение в '+hits.length+' из '+frames.length+' положений':
      'Обнаружено пересечение'):(moving?'В проверенных положениях пересечений нет':'Пересечений нет')}</strong>
    {moving&&<>
      <div className="kd-contact-controls">
        <button type="button" aria-label="Предыдущее положение" disabled={!index} onClick={()=>jump(index-1)}>‹</button>
        <input aria-label="Положение механизма" type="range" min={0} max={frames.length-1}
          value={index} onChange={e=>jump(e.target.valueAsNumber)}/>
        <button type="button" aria-label="Следующее положение" disabled={index===frames.length-1} onClick={()=>jump(index+1)}>›</button>
      </div>
      <div className="kd-contact-nav">
        <button type="button" onClick={()=>play(!playing)}>{playing?'Пауза':'Пуск'}</button>
        {contact>=0&&result.hinge&&<button type="button" onClick={()=>{jump(contact);focus(match[contact]);}}>Первый контакт</button>}
        {hits.length>0&&<button type="button" onClick={()=>jump(frames.indexOf(first))}>Первое пересечение</button>}
        <output>{position}</output>
      </div>
    </>}
    {frame.pairs.length>0&&<div className="kd-contact-pairs">
      {frame.pairs.map((p,i)=><button type="button" key={p.a+'-'+p.b} onClick={()=>{focus(i);play(false);}}
        data-volume={p.volume} data-gap={p.gap} aria-pressed={i===pair}>
        <span>{name(p.a)} ↔ {name(p.b)}</span>
        <b>{p.volume>0?'Пересечение '+format(p.volume)+' '+length+'³':severity(p)===2?'Касание':'Зазор '+format(p.gap)+' '+length}</b>
      </button>)}
    </div>}
    {result.hinge&&<small>Поворот ведущего звена относительно неподвижных деталей · проверок зазора {result.hinge.checks}.
      {result.hinge.incomplete?' Достигнут предел поиска контакта. Сузьте диапазон углов.':''}</small>}
    <small>Проверено деталей — {count}.{moving?' Положений — '+frames.length+'. Между ними возможны пропуски. Для уточнения уменьшите интервал.':''}</small>
  </div>;
}
