import type { CadCommandResult } from '../../contracts/commands';
import type { CadAssemblyDocument } from '../../contracts/document';
import { createCadId, type CadMateId } from '../../contracts/ids';
import { isJoint, jointType, restPose, type Joint, type JointEdit } from '../../contracts/assemblyJoints';
import { isPassive, linkedBars } from '../../contracts/fourBar';
import { defineLoop, installExample } from './FourBar';
import { neutral } from '../../contracts/jointTransforms';

export function changeJoint(doc:CadAssemblyDocument,edit:JointEdit):CadCommandResult {
  const change=structuredClone(edit);
  if(change.op==='exampleLoop')return installExample(doc);
  if(change.op==='fourBar')return defineLoop(doc,change.spec,change.id);
  if(change.op==='attach'){
    if(change.spec.loop!==undefined)throw Error('Для замыкания используйте команду «Четырёхзвенник».');
    const parent=doc.occurrences.find(o=>o.id===change.parent);
    const child=doc.occurrences.find(o=>o.id===change.child);
    if(!parent||!child||parent===child||typeof change.asBuilt!=='boolean')throw Error('Выберите две разные детали');
    if([parent,child].some(o=>o.part&&o.part.units!==doc.units))
      throw Error('Для соединения единицы измерения обеих деталей должны совпадать с единицами сборки ('+doc.units+').');
    const id=createCadId<CadMateId>('mate');
    const offset=change.asBuilt?restPose(parent,child,change.spec):neutral();
    const joint:Joint={id,type:jointType,occurrenceIds:[parent.id,child.id],references:[],suppressed:false,
      parameters:{...change.spec,offset,wasFixed:child.fixed}};
    doc.mates.push(joint);
    child.fixed=false;
    return {ok:true,changed:true,createdIds:[id]};
  }
  const i=doc.mates.findIndex(m=>m.id===change.id),joint=doc.mates[i];
  if(!isJoint(joint))throw Error('Соединение отсутствует в сборке');
  if(isPassive(doc,joint.id))throw Error('Измените ведущий угол четырёхзвенника.');
  if(joint.parameters.loop){
    const group=linkedBars(doc,joint);
    if(change.op==='adjust'){
      // Standard angle drives, including trajectory preview, cannot silently
      // detach the output links or replace a stored datum.
      if(change.spec.kind!=='revolute'||change.spec.drive)throw Error('Укажите угол ведущего звена.');
      doc.mates[i]={...joint,parameters:{...joint.parameters,values:change.spec.values}};
    }else{
      const off=change.op==='detach'||change.suppressed;
      if(typeof off!=='boolean')throw Error('Выберите состояние механизма.');
      for(const m of group){
        const item=doc.occurrences.find(o=>o.id===m.occurrenceIds[1])!;
        item.fixed=off?m.parameters.wasFixed:false;
        const at=doc.mates.indexOf(m);
        if(change.op==='detach')doc.mates.splice(at,1);
        else doc.mates[at]={...m,suppressed:off};
      }
    }
    return {ok:true,changed:true};
  }
  if(change.op==='adjust'&&change.spec.loop!==undefined)throw Error('Создайте четырёхзвенник отдельно.');
  const child=doc.occurrences.find(o=>o.id===joint.occurrenceIds[1]);
  if(!child)throw Error('Подвижная деталь отсутствует в сборке');
  const {offset,wasFixed}=joint.parameters;
  if(change.op==='detach'){
    child.fixed=wasFixed;
    doc.mates.splice(i,1);
  }else if(change.op==='suppressJoint'){
    if(typeof change.suppressed!=='boolean')throw Error('Выберите состояние соединения');
    child.fixed=change.suppressed?wasFixed:false;
    doc.mates[i]={...joint,suppressed:change.suppressed};
  }else{
    doc.mates[i]={...joint,parameters:{...change.spec,offset:change.align?neutral():offset,wasFixed}};
  }
  return {ok:true,changed:true};
}
