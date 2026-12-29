import type { CadAssemblyDocument } from '../../contracts/document';
import { isJoint, moves, type Joint, type JointSpec, type Dof, type MotionLink } from '../../contracts/assemblyJoints';
import { Numeric, labels, types } from './JointFields';

const unit=(key:Dof)=>key==='distance'||key==='side'?'мм':'°';
type Props={doc:CadAssemblyDocument;joint?:Joint;s:JointSpec;set(p:JointSpec):void};
export function MotionLinkFields({doc,joint,s,set}:Props){
  const targets=moves[s.kind],d=s.drive;
  const sources=doc.mates.filter(isJoint).filter(m=>m.id!==joint?.id&&moves[m.parameters.kind].length>0);
  if(!sources.length||!targets.length)return null;
  const source=sources.find(m=>m.id===d?.source);
  function change(drive?:MotionLink){
    const from=sources.find(m=>m.id===drive?.source);
    const values={...s.values};
    if(drive&&from&&!from.suppressed&&!joint?.suppressed){
      values[drive.output]=from.parameters.values[drive.input]!/drive.per*drive.by+drive.phase;
    }
    set({...s,values,drive});
  }
  function dof(label:string,keys:readonly Dof[],key:Dof,choose:(v:Dof)=>void){
    return <label>{label}<select aria-label={label} value={key} onChange={e=>choose(e.target.value as Dof)}>
      {keys.map(k=><option key={k} value={k}>{labels[k]}</option>)}
    </select></label>;
  }
  return <section className="kd-transfer">
    <label>Передача<select aria-label="Передача движения" value={source?.id??''} onChange={e=>{
      const from=sources.find(m=>m.id===e.target.value);
      if(!from){change();return;}
      change({source:from.id,input:moves[from.parameters.kind][0]!,output:targets[0]!,per:1,by:-1,phase:0});
    }}>
      <option value="">Без передачи</option>
      {sources.map(m=><option key={m.id} value={m.id}>
        {types[m.parameters.kind]} · {m.occurrenceIds.map(id=>doc.occurrences.findIndex(o=>o.id===id)+1).join(' → ')}
      </option>)}
    </select></label>
    {d&&source&&<>
      {dof('Источник',moves[source.parameters.kind],d.input,input=>change({...d,input}))}
      {dof('Результат',targets,d.output,output=>change({...d,output}))}
      <label>Ведущий шаг, {unit(d.input)}
        <Numeric label="Ведущий шаг" value={d.per} update={per=>change({...d,per})}/></label>
      <label>Ведомый шаг, {unit(d.output)}
        <Numeric label="Ведомый шаг" value={d.by} update={by=>change({...d,by})}/></label>
      <label>Смещение, {unit(d.output)}
        <Numeric label="Смещение передачи" value={d.phase} update={phase=>change({...d,phase})}/></label>
      <small>{source.suppressed?'Ведущее соединение отключено.':'Отрицательный ведомый шаг меняет направление движения.'}</small>
    </>}
  </section>;
}
