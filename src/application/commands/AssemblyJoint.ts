import type { CadCommandResult } from '../../contracts/commands';
import type { CadAssemblyDocument } from '../../contracts/document';
import { createCadId, type CadMateId } from '../../contracts/ids';
import { isJoint, jointType, restPose, type Joint, type JointEdit } from '../../contracts/assemblyJoints';
import { neutral } from '../../contracts/jointTransforms';

export function changeJoint(doc:CadAssemblyDocument,edit:JointEdit):CadCommandResult {
  const change=structuredClone(edit);
  if(change.op==='attach'){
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
