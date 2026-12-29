import {editComponent} from './commands/AssemblyComponent';
import {isJoint,moves,type Dof} from '../contracts/assemblyJoints';
import {isPassive} from '../contracts/fourBar';
import type {CadAssemblyDocument} from '../contracts/document';
import type {Travel,Position} from '../contracts/assemblyInspection';

export function availableDrives(doc:CadAssemblyDocument){
  return doc.mates.filter(isJoint).flatMap(m=>{
    if(m.suppressed||isPassive(doc,m.id))return [];
    const p=m.parameters;
    return (moves[p.kind] as readonly Dof[]).filter(axis=>axis!==p.drive?.output)
      .map(axis=>({joint:m,axis,limits:p.limits?.[axis],current:p.values[axis]??0}));
  });
}

/** Running the edit on a private pose snapshot also resolves transmissions,
 * closed loops, oriented datums and travel limits. Never advance the live history. */
export function positionAt(doc:CadAssemblyDocument,travel?:Travel){
  const current=(d:CadAssemblyDocument)=>d.occurrences.map(o=>o.transform);
  if(!travel)return (_:number):Position=>({poses:current(doc)});
  const {id,axis,from,to,steps}=travel;
  if(!Number.isInteger(steps)||steps<1||steps>360||![from,to].every(Number.isFinite)||to===from)
    throw Error('Укажите разные границы и от 1 до 360 интервалов');
  const driver=availableDrives(doc).find(v=>v.joint.id===id&&v.axis===axis);
  if(!driver)throw Error('Соединение недоступно для движения');
  const p=driver.joint.parameters;
  return (t:number):Position=>{
    const at=t===1?to:from+(to-from)*t;
    const frame={...doc};
    try{
      editComponent(frame,{op:'adjust',id,spec:{...p,values:{...p.values,[axis]:at}}});
      return {poses:current(frame),at};
    }catch(e){throw Error('Положение '+Number(at.toFixed(5))+'. '+(e as Error).message);}
  };
}
