import type { CadAssemblyDocument, CadAssemblyMate, CadAssemblyOccurrence, CadTransform } from './document';
import type { CadMateId, CadOccurrenceId } from './ids';
import { solveLoops, type Closure, type FourBarEdit } from './fourBar';
import { construct } from './construction';
import { datums } from './construction/datums';
import { times, vectorOK } from './spatial';
import type { V3 } from './spatial';
import { composePose as pose, directedFrame, frameAt, inverse, product, samePose, spinAbout, validPose } from './jointTransforms';

export const jointType='asa.joint/1';
export const moves={
  rigid:[],revolute:['angle'],slider:['distance'],cylindrical:['angle','distance'],
  screw:['angle'],planar:['distance','side','angle'],ball:['tilt','swing','angle'],
  slot:['distance','angle'],
} as const;
export type JointKind=keyof typeof moves;
export type Dof=(typeof moves)[JointKind][number];
export type JointFrame={origin:V3;axis:V3;anchor?:string;anchorTool?:string;flip?:boolean};
export type MotionLink={source:CadMateId;input:Dof;output:Dof;per:number;by:number;phase:number};
export type JointSpec={
  drive?:MotionLink;gap?:number;clock?:number;loop?:Closure;
  kind:JointKind; base:JointFrame; tip:JointFrame;
  values:Partial<Record<Dof,number>>;limits?:Partial<Record<Dof,[number,number]>>;
  lead?:number;
};
export type JointParameters=JointSpec & {offset:CadTransform;wasFixed:boolean};
export type Joint=CadAssemblyMate & {parameters:JointParameters};
export type JointEdit=FourBarEdit
  | {op:'attach';parent:CadOccurrenceId;child:CadOccurrenceId;spec:JointSpec;asBuilt:boolean}
  | {op:'adjust';id:CadMateId;spec:JointSpec;align?:boolean}
  | {op:'suppressJoint';id:CadMateId;suppressed:boolean}
  | {op:'detach';id:CadMateId};
export function isJoint(m:CadAssemblyMate):m is Joint{return m?.type===jointType;}

export function jointDatums(item:CadAssemblyOccurrence){
  return item.part?.constructions?.filter(c=>!c.sketchId&&Object.hasOwn(datums,c.tool))??[];
}
export function jointFrame(item:CadAssemblyOccurrence,frame:JointFrame){
  // Even hidden fallback values are serialized. A non-finite coordinate
  // would turn into null in JSON and break the next detach.
  if(!frame||!vectorOK(frame.origin)||!vectorOK(frame.axis)||Math.hypot(...frame.axis)<1e-9||
     frame.flip!==undefined&&typeof frame.flip!=='boolean')throw Error('Проверьте точку и ось соединения');
  if(frame.anchor===undefined)return frameAt(frame.origin,frame.axis);
  const items=jointDatums(item).filter(c=>c.id===frame.anchor&&c.tool===(frame.anchorTool??'jointOrigin'));
  if(items.length!==1)throw Error('Опора соединения не найдена однозначно в детали «'+item.name+'».');
  const g=construct(items[0].tool,items[0].values);
  const sign=frame.flip?-1:1;
  if(g.plane)return directedFrame([...g.plane.origin],times([...g.plane.normal],sign),[...g.plane.u]);
  if(g.axis)return frameAt([...g.axis[0]],times([...g.axis[1]],sign));
  if(g.points?.length===1)return frameAt([...g.points[0]],frame.axis);
  throw Error('Выберите точку, плоскость или ось соединения');
}
// The as-built offset is expressed in the parent's joint frame, never in
// world coordinates. Rotating a parent therefore carries all child axes.
export function restPose(parent:CadAssemblyOccurrence,child:CadAssemblyOccurrence,s:JointSpec) {
  return pose(inverse(pose(parent.transform,jointFrame(parent,s.base))),pose(child.transform,jointFrame(child,s.tip)));
}
export function motion(s:JointSpec):CadTransform {
  if(!s||!Object.hasOwn(moves,s.kind)||!s.values||typeof s.values!=='object')
    throw Error('Проверьте тип соединения и значения перемещений');
  const keys:readonly Dof[]=moves[s.kind];
  const bounded=(x:unknown)=>typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<=1e6;
  for(const k of [...Object.keys(s.values),...Object.keys(s.limits??{})]){
    if(!keys.includes(k as Dof))throw Error('Недопустимая степень свободы');
  }
  for(const k of keys){
    const x=s.values[k],limit=s.limits?.[k];
    if(x===undefined||!bounded(x))throw Error('Задайте величину перемещения');
    if(limit!==undefined&&(!Array.isArray(limit)||limit.length!==2||!limit.every(bounded)||
      limit[0]>=limit[1]||x<limit[0]||x>limit[1]))throw Error('Движение должно находиться в заданных пределах');
  }
  const {angle=0,distance=0,side=0,tilt=0,swing=0}=s.values;
  const {gap=0,clock=0}=s;
  if(!bounded(gap)||!bounded(clock))throw Error('Проверьте зазор и установочный угол');
  if(s.kind==='screw'&&(!bounded(s.lead)||!s.lead))throw Error('Шаг винта не должен быть нулевым');
  const translation:V3=s.kind==='planar'||s.kind==='slot'?[distance,side,0]:
    [0,0,s.kind==='screw'?angle*s.lead!/360:distance];
  const position:CadTransform={translation:[0,0,gap],rotationQuaternion:spinAbout(2,clock)};
  return pose(position,{translation,rotationQuaternion:product(spinAbout(2,angle),product(spinAbout(1,swing),spinAbout(0,tilt)))});
}

/** Direct kinematics for a forest of directed joints. Each child has one
 * incoming constraint. Reject incompatible loops before publishing any pose.
 * Opaque historical mates remain untouched and reserve their components. */
export function jointPoses(doc:CadAssemblyDocument){
  const poses=new Map<CadOccurrenceId,CadTransform>();
  if(!doc.mates.some(isJoint))return poses;
  const items=new Map(doc.occurrences.map(o=>[o.id,o]));
  const opaque=new Set(doc.mates.filter(m=>!isJoint(m)).flatMap(m=>m.occurrenceIds));
  const outgoing=new Map<CadOccurrenceId,Joint[]>(),incoming=new Set<CadOccurrenceId>();
  const ids=new Set<CadMateId>();
  for(const m of doc.mates){
    if(!isJoint(m))continue;
    const [a,b]=m.occurrenceIds,params=m.parameters,parent=items.get(a),child=items.get(b);
    if(!parent||!child||a===b||m.occurrenceIds.length!==2||!m.id||ids.has(m.id)||
       !Array.isArray(m.references)||m.references.length||typeof m.suppressed!=='boolean'||typeof params?.wasFixed!=='boolean')
      throw Error('Проверьте состав соединения');
    if(opaque.has(a)||opaque.has(b))throw Error('Компонент уже связан другим сопряжением');
    if(incoming.has(b))throw Error('У подвижной детали уже есть ведущее соединение');
    if(!validPose(parent.transform)||!validPose(child.transform)||!validPose(params.offset))
      throw Error('Некорректное положение компонента');
    ids.add(m.id);incoming.add(b);
    if(!outgoing.has(a))outgoing.set(a,[]);
    outgoing.get(a)!.push(m);
  }
  const queue=doc.occurrences.filter(o=>!incoming.has(o.id));
  for(let i=0;i<queue.length;i++){
    const parent=queue[i];
    for(const m of outgoing.get(parent.id)??[]){
      const child=items.get(m.occurrenceIds[1])!,s=m.parameters;
      const base=jointFrame(parent,s.base),tip=jointFrame(child,s.tip),delta=motion(s);
      if(!m.suppressed){
        const origin=pose(poses.get(parent.id)??parent.transform,base);
        const t=pose(pose(pose(origin,delta),s.offset),inverse(tip));
        if(!validPose(t))throw Error('Недопустимый результат перемещения');
        poses.set(child.id,t);
      }
      queue.push(child);
    }
  }
  if(queue.length!==doc.occurrences.length)throw Error('Замкнутая цепь соединений. Измените ведущую деталь.');
  return poses;
}
/** Resolve signed gear, rack and linear travel ratios in dependency order.
 * Stored values are the actual joint positions, also readable by clients
 * which render transforms without running the solver. */
export function solveDrives(mates:CadAssemblyMate[]){
  const joints=mates.filter(isJoint);
  if(!joints.some(m=>m.parameters.drive!==undefined))return mates;
  const byId=new Map(joints.map(m=>[m.id,m]));
  if(byId.size!==joints.length)throw Error('Повтор идентификатора соединения');
  const outgoing=new Map<CadMateId,Joint[]>(),queue:Joint[]=[];
  const has=(m:Joint,k:Dof)=>(moves[m.parameters.kind] as readonly Dof[]).includes(k);
  for(const m of joints){
    const d=m.parameters.drive;
    if(d===undefined){queue.push(m);continue;}
    const source=byId.get(d.source);
    if(!source)throw Error('Сначала отключите зависимую передачу движения.');
    if(!has(source,d.input)||!has(m,d.output))
      throw Error('Тип соединения не поддерживает заданную передачу движения');
    if(![d.per,d.by,d.phase].every(Number.isFinite)||d.per<=0||d.by===0)
      throw Error('Задайте положительный ведущий и ненулевой ведомый шаг');
    if(!outgoing.has(d.source))outgoing.set(d.source,[]);
    outgoing.get(d.source)!.push(m);
  }
  for(let i=0;i<queue.length;i++){
    const source=queue[i];
    for(const follower of outgoing.get(source.id)??[]){
      const p=follower.parameters,d=p.drive!;
      const position=source.parameters.values[d.input]!/d.per*d.by+d.phase;
      if(!source.suppressed&&!follower.suppressed&&position!==p.values[d.output]){
        const moved={...follower,parameters:{...p,values:{...p.values,[d.output]:position}}};
        queue.push(moved);byId.set(follower.id,moved);
      }else queue.push(follower);
    }
  }
  if(queue.length!==joints.length)throw Error('Циклическая передача движения');
  return mates.map(m=>isJoint(m)?byId.get(m.id)!:m);
}

export function solveJointState(doc:CadAssemblyDocument){
  return solveDrives(solveLoops(doc,doc.mates.filter(isJoint),jointFrame));
}
export function validateAssemblyJoints(doc:CadAssemblyDocument){
  if(solveJointState(doc).some((m,i)=>doc.mates[i]!==m))
    throw Error('Проверьте положение ведомого соединения');
  const poses=jointPoses(doc);
  for(const item of doc.occurrences){
    const target=poses.get(item.id);
    if(target&&!samePose(item.transform,target))throw Error('Положение не соответствует соединению «'+item.name+'».');
  }
}
