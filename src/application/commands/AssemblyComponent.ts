import type { CadCommandResult, ComponentEdit, ComponentPlacement } from '../../contracts/commands';
import { validateCadDocument, type CadAssemblyDocument, type CadTransform } from '../../contracts/document';
import { createCadId, type CadOccurrenceId } from '../../contracts/ids';
import { validPin } from '../../contracts/assembly';
import { isJoint, jointPoses, solveJointState, type JointEdit } from '../../contracts/assemblyJoints';
import { product, spinAbout } from '../../contracts/jointTransforms';
import { changeJoint } from './AssemblyJoint';

function xyz(point:ComponentPlacement['translation']):ComponentPlacement['translation'] {
  if (!Array.isArray(point)||point.length!==3||!point.every(Number.isFinite))
    throw Error('Проверьте положение компонента');
  return [point[0],point[1],point[2]];
}

/** Rotate about the fixed assembly axes through the component origin.
 * The viewport consumes XYZW quaternions. Left multiplication uses world axes. */
function rotated(q:CadTransform['rotationQuaternion'],axis:'X'|'Y'|'Z',degrees:number):CadTransform['rotationQuaternion'] {
  if(!['X','Y','Z'].includes(axis)||!Number.isFinite(degrees)||degrees%360===0)
    throw Error('Задайте ось и ненулевой угол поворота');
  return product(spinAbout(axis==='X'?0:axis==='Y'?1:2,degrees),q);
}

export function editComponent(doc:CadAssemblyDocument,p:ComponentEdit):CadCommandResult {
  const joint=p.op==='fourBar'||p.op==='exampleLoop'||p.op==='attach'||p.op==='adjust'||p.op==='suppressJoint'||p.op==='detach';
  if(!joint&&!doc.mates.some(isJoint))return modify(doc,p);
  // Keep the original poses, fixed flags and revision pins intact on errors.
  // Immutable part snapshots may be several MB and are shared until replaced.
  const next={...doc,mates:doc.mates.slice(),occurrences:doc.occurrences.map(o=>({...o,transform:{...o.transform}}))};
  const result=joint?changeJoint(next,p):modify(next,p);
  next.mates=solveJointState(next);
  const poses=jointPoses(next);
  for(const item of next.occurrences)item.transform=poses.get(item.id)??item.transform;
  doc.mates=next.mates;
  doc.occurrences=next.occurrences;
  return result;
}

function modify(doc:CadAssemblyDocument,p:Exclude<ComponentEdit,JointEdit>):CadCommandResult {
  const changed={ok:true,changed:true} as const;
  const find=(id:CadOccurrenceId)=>{
    const item=doc.occurrences.find(o=>o.id===id);
    if(!item)throw Error('Компонент отсутствует в сборке');
    if(p.op!=='visibility'&&p.op!=='duplicate'){
      for(const m of doc.mates){
        if(!m.occurrenceIds.includes(id))continue;
        if(!isJoint(m)||p.op==='remove')throw Error('Компонент связан сопряжением. Сначала снимите сопряжение.');
        if(p.op!=='refresh'&&p.op!=='pinLocal'&&!m.suppressed&&m.occurrenceIds[1]===id)
          throw Error('Измените параметры соединения или временно отключите его.');
      }
    }
    return item;
  };
  if(p.op==='add'){
    const { name, source, translation, part } = structuredClone(p.placement);
    if (typeof name!=='string'||!name.trim()||source.kind !== 'part' || !source.projectId ||
        !source.documentId || !Number.isSafeInteger(source.revision)||source.revision!<0)
      throw Error('Проверьте источник компонента');
    if(part!==undefined){
      if(part?.kind!=='part'||part.documentId!==source.documentId||part.units!==doc.units||!validPin(source))
        throw Error('Деталь не соответствует источнику сборки');
      validateCadDocument(part);
    }
    const id=createCadId<CadOccurrenceId>('occ');
    doc.occurrences.push({id,name,source,...(part?{part}:{}),fixed:true,visible:true,suppressed:false,
      transform:{translation:xyz(translation),rotationQuaternion:[0,0,0,1]}});
    return {...changed,createdIds:[id]};
  }
  if(p.op==='refresh'){
    if (!p.ids.length||new Set(p.ids).size!==p.ids.length||!p.projectId||
        !Number.isSafeInteger(p.from)||p.from<1||!Number.isSafeInteger(p.revision)||p.revision<=p.from||
        p.part?.kind!=='part'||p.part.units!==doc.units)
      throw Error('Нужна более новая редакция этой детали.');
    validateCadDocument(p.part);
    const targets=p.ids.map(find);
    // Validate every target before changing any one of them. Distinct revision
    // pins in this assembly are independent even if the same project is used.
    if(targets.some(o=>!o.part||o.source.versionId!==undefined||o.source.kind!=='part'||
        o.source.documentId!==p.part.documentId||o.part.documentId!==p.part.documentId||
        o.source.projectId!==p.projectId||o.source.revision!==p.from))
      throw Error('Состав или редакция изменились. Проверьте источник заново.');
    for(const item of targets){
      item.source={...item.source,revision:p.revision};
      item.part=structuredClone(p.part);
    }
    return changed;
  }
  const item=find(p.id);
  switch(p.op){
    case 'pinLocal': {
      const pin={...item.source,projectId:'local:'+p.projectId,versionId:'local:'+p.revision};
      if(item.part||item.source.versionId!==undefined||item.source.kind!=='part'||
          item.source.projectId!==p.projectId||item.source.revision!==p.revision||!validPin(pin)||
          p.part?.kind!=='part'||p.part.documentId!==item.source.documentId||p.part.units!==doc.units)
        throw Error('Указанная редакция детали недоступна');
      validateCadDocument(p.part);
      item.part=structuredClone(p.part);item.source=pin;
      break;
    }
    case 'move':
      item.transform.translation=xyz(p.translation);
      break;
    case 'duplicate': {
      const id=createCadId<CadOccurrenceId>('occ');
      const copy=structuredClone(item);
      copy.transform.translation=xyz(p.translation);
      doc.occurrences.push({...copy,id,visible:true,fixed:true});
      return {...changed,createdIds:[id]};
    }
    case 'rotate':
      item.transform.rotationQuaternion=rotated(item.transform.rotationQuaternion,p.axis,p.degrees);
      break;
    case 'resetRotation':
      item.transform.rotationQuaternion=[0,0,0,1];
      break;
    case 'visibility':
      if(typeof p.visible!=='boolean')throw Error('Проверьте видимость компонента');
      item.visible=p.visible;
      break;
    case 'remove':
      doc.occurrences.splice(doc.occurrences.indexOf(item),1);
      break;
    default: throw Error('Неизвестная операция над компонентом');
  }
  return changed;
}
