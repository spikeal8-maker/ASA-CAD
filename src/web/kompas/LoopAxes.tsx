import type { CadAssemblyDocument,CadAssemblyOccurrence } from '../../contracts/document';
import { jointDatums,jointFrame,type JointFrame } from '../../contracts/assemblyJoints';
import { solveLoop,type Bar,type FourBarSpec } from '../../contracts/fourBar';
import { Numeric,Port } from './JointFields';

const names=['Стойка AD','Кривошип AB','Шатун BC','Коромысло DC'];
const gapNames=['A · стойка → кривошип','B · кривошип → шатун','D · стойка → коромысло','C · коромысло → шатун'];
export type PickAxis={index:number;key:'start'|'end'};

function bar(item:CadAssemblyOccurrence):Bar{
  const datums=jointDatums(item).filter(c=>{
    try{jointFrame(item,{origin:[0,0,0],axis:[0,0,1],anchor:c.id,anchorTool:c.tool});return true;}
    catch{return false;}
  });
  const point=(i:number):JointFrame=>({
    origin:[0,0,0],axis:[0,0,1],
    ...datums[i]?{anchor:datums[i].id,anchorTool:datums[i].tool}:{},
  });
  return {id:item.id,start:point(0),end:point(1)};
}
export function initialBars(doc:CadAssemblyDocument):FourBarSpec{
  const available=[...doc.occurrences].sort((a,b)=>Number(!!b.part)-Number(!!a.part));
  return {bars:available.slice(0,4).map(bar) as FourBarSpec['bars'],gaps:[0,0,0,0],angle:45,side:1};
}
export function axisChange(s:FourBarSpec,p:PickAxis,f:JointFrame):FourBarSpec{
  const bars:FourBarSpec['bars']=[...s.bars];
  bars[p.index]={...bars[p.index],[p.key]:f};
  return {...s,bars};
}

type Props={
  doc:CadAssemblyDocument;locked:boolean;s:FourBarSpec;set(s:FourBarSpec):void;
  target?:PickAxis;pick(t?:PickAxis):void;
};
export function LoopAxes({doc,locked,s,set,target,pick}:Props){
  function select(index:number,id:string){
    const bars:FourBarSpec['bars']=[...s.bars],other=bars.findIndex(b=>b.id===id);
    if(other>=0)bars[other]=bars[index];
    bars[index]=other>=0?s.bars[other]:bar(doc.occurrences.find(o=>o.id===id)!);
    set({...s,bars});
  }
  function gap(i:number,n:number){
    const gaps:FourBarSpec['gaps']=[...s.gaps];gaps[i]=n;
    set({...s,gaps});
  }
  let closing:number|undefined;
  try{closing=solveLoop(doc,s,jointFrame,true).closing;}catch{/* The editor shows the solve error. */}
  return <>
    <details className="kd-jport kd-gap">
      <summary>Зазоры вдоль осей · {doc.units==='mm'?'мм':doc.units}</summary>
      {s.gaps.map((v,i)=><label key={i}>{gapNames[i]}<Numeric label={gapNames[i]} value={v} update={n=>gap(i,n)}/></label>)}
      <button disabled={closing===undefined} onClick={()=>gap(3,+closing!.toFixed(7))}>Подобрать зазор C</button>
    </details>
    <small>Плоский механизм — оси параллельны. Сферический — все оси пересекаются в одном центре. Координаты от начала детали.</small>
    {s.bars.map(({id,start,end},index)=>{
      const item=doc.occurrences.find(o=>o.id===id)!;
      const name=names[index];
      function point(frame:JointFrame,key:PickAxis['key']){
        const selected=target?.index===index&&target.key===key;
        const axis=name.at(key==='start'?-2:-1);
        return <Port item={item} title={name+' · '+axis} frame={frame} picking={selected}
          set={v=>set(axisChange(s,{index,key},v))} pick={()=>pick(selected?undefined:{index,key})}/>;
      }
      return <div key={index} className="kd-loopbar">
        <label>{name}<select aria-label={name} disabled={locked||!!target} value={id}
          onChange={e=>select(index,e.target.value)}>
          {doc.occurrences.map((o,i)=><option key={o.id} value={o.id} disabled={!o.part}>{i+1}. {o.name}</option>)}
        </select></label>
        {point(start,'start')}{point(end,'end')}
      </div>;
    })}
  </>;
}
