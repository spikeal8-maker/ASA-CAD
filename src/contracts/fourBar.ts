import {sphericalLoop} from './sphericalLoop';
import type { Joint,JointFrame } from './assemblyJoints';
import type { CadAssemblyDocument,CadAssemblyOccurrence,CadTransform } from './document';
import type { CadMateId,CadOccurrenceId } from './ids';
import { composePose as pose,inverse,neutral,samePose,spinAbout,validPose } from './jointTransforms';

export type Bar={id:CadOccurrenceId;start:JointFrame;end:JointFrame};
export type FourBarSpec={
  // Frame AD, crank AB, coupler BC and rocker DC. Signed gaps
  // are measured along local +Z, from A to B to C and from A to D to C.
  bars:[Bar,Bar,Bar,Bar];gaps:[number,number,number,number];side:1|-1;angle:number;
  limit?:[number,number];
};
export type Closure={rod:CadMateId;rocker:CadMateId;pin:JointFrame;pivot:JointFrame;gap:number;side:1|-1};
export type FourBarEdit={op:'fourBar';spec:FourBarSpec;id?:CadMateId}|{op:'exampleLoop'};
type Resolve=(o:CadAssemblyOccurrence,frame:JointFrame)=>CadTransform;
type Group=[Joint,Joint,Joint];
const degrees=(x:number)=>x*180/Math.PI;
const wrap=(angle:number)=>((angle+540)%360+360)%360-180;
const around=(v:readonly number[])=>degrees(Math.atan2(v[1],v[0]));

export function isPassive(doc:CadAssemblyDocument,id:CadMateId){
  return doc.mates.some(m=>{
    const loop=(m as Joint).parameters?.loop;
    return m.type==='asa.joint/1'&&!!loop&&(loop.rod===id||loop.rocker===id);
  });
}
export function linkedBars(doc:CadAssemblyDocument,driver:Joint):Group{
  const c=driver.parameters.loop;
  const joint=(id:CadMateId)=>doc.mates.find(m=>m.id===id&&m.type===driver.type) as Joint|undefined;
  const rod=c&&joint(c.rod),rocker=c&&joint(c.rocker);
  if(!rod||!rocker||rod.parameters.loop!==undefined||rocker.parameters.loop!==undefined||
     driver.occurrenceIds[1]!==rod.occurrenceIds[0]||driver.occurrenceIds[0]!==rocker.occurrenceIds[0]||
     new Set([driver,rod,rocker].flatMap(m=>m.occurrenceIds)).size!==4)
    throw Error('Проверьте четыре звена и их соединения');
  return [driver,rod,rocker];
}
export function barSpec(doc:CadAssemblyDocument,driver:Joint):FourBarSpec{
  const [a,b,d]=linkedBars(doc,driver),loop=a.parameters.loop!;
  const bar=(id:CadOccurrenceId,start:JointFrame,end:JointFrame)=>({id,start,end});
  return {
    bars:[
      bar(a.occurrenceIds[0],a.parameters.base,d.parameters.base),
      bar(a.occurrenceIds[1],a.parameters.tip,b.parameters.base),
      bar(b.occurrenceIds[1],b.parameters.tip,loop.pin),
      bar(d.occurrenceIds[1],d.parameters.tip,loop.pivot),
    ],
    gaps:[a.parameters.gap??0,b.parameters.gap??0,d.parameters.gap??0,loop.gap],
    angle:a.parameters.values.angle!,side:loop.side,limit:a.parameters.limits?.angle,
  };
}
function shift(x:number,y:number,z:number,angle=0):CadTransform{
  return {translation:[x,y,z],rotationQuaternion:spinAbout(2,angle)};
}
function basis(t:CadTransform){
  const [x,y,z,w]=t.rotationQuaternion;
  if(Math.hypot(x,y)>1e-8&&Math.hypot(z,w)>1e-8)
    throw Error('Оси шарниров каждого звена должны быть параллельны');
}

/** Solve in A's local coordinates. Intersect the actual B and D orbits.
 * Rotation about each named datum includes its clocking and direction.
 * The fourth bearing must agree in all three coordinates, not only XY. */
export function solveLoop(doc:CadAssemblyDocument,s:FourBarSpec,frame:Resolve,fit=false){
  if(!s||!Array.isArray(s.bars)||s.bars.length!==4||new Set(s.bars.map(b=>b.id)).size!==4||
    !Array.isArray(s.gaps)||s.gaps.length!==4||!s.gaps.every(x=>Number.isFinite(x)&&Math.abs(x)<=1e6)||
    ![1,-1].includes(s.side)||!Number.isFinite(s.angle)||Math.abs(s.angle)>1e6)
    throw Error('Проверьте четыре детали, угол и смещения осей.');
  const frames=s.bars.map(({id,start,end})=>{
    const item=doc.occurrences.find(o=>o.id===id);
    if(!item?.part)throw Error('Закрепите детали в сборке и выберите четыре разных звена.');
    if(item.part.units!==doc.units)throw Error('Единицы звеньев должны совпадать с единицами сборки');
    return pose(inverse(frame(item,start)),frame(item,end));
  });
  const tilted=frames.every(t=>{
    const [x,y,z,w]=t.rotationQuaternion;
    return Math.hypot(x,y)>1e-8&&Math.hypot(z,w)>1e-8;
  });
  if(tilted)return sphericalLoop(s,frames,fit);
  const records=frames.map((t,i)=>{
    const item=doc.occurrences.find(o=>o.id===s.bars[i].id)!;
    basis(t);
    const [x,y]=t.translation,len=Math.hypot(x,y);
    if(len<1e-5)throw Error('В детали «'+item.name+'» совпадают оси. Задайте две разные точки.');
    return {t,len,angle:around(t.translation)};
  });
  const [ground,crank,rod,rocker]=records,[ga,gb,gd,gc]=s.gaps;
  const clock=wrap(ground.angle-crank.angle);
  const a=shift(0,0,ga,s.angle+clock),b=pose(a,crank.t),d=ground.t;
  const [x,y]=b.translation,dx=d.translation[0]-x,dy=d.translation[1]-y,h=Math.hypot(dx,dy);
  const r=rod.len,k=rocker.len,eps=Math.max(1,h,r,k)*1e-8;
  if(h<=eps)throw Error('Оси B и D совпали. Выберите другой угол.');
  if(h>r+k+eps||h<Math.abs(r-k)-eps)
    throw Error('Звенья не замыкаются. Измените угол или расстояние между осями.');
  if(h>=r+k-eps||h<=Math.abs(r-k)+eps)
    throw Error('Мёртвая точка механизма. Измените угол кривошипа.');
  const along=(h*h+(r-k)*(r+k))/(2*h),height=s.side*Math.sqrt((r-along)*(r+along));
  const target=shift(x+(along*dx-height*dy)/h,y+(along*dy+height*dx)/h,0);
  const direct=(o:CadTransform,end:typeof rod,gap:number)=>{
    const angle=wrap(around(pose(inverse(o),target).translation)-end.angle);
    const pin=pose(pose(o,shift(0,0,gap,angle)),end.t);
    return {angle,pin};
  };
  const out=direct(b,rod,gb),arm=direct(d,rocker,gd);
  const closing=pose(inverse(arm.pin),out.pin).translation[2];
  const check=pose(arm.pin,shift(0,0,fit?closing:gc));
  if(![...out.pin.translation,...check.translation].every(Number.isFinite)||
     out.pin.translation.some((v,i)=>Math.abs(v-check.translation[i])>1e-6))
    throw Error('Оси C не совпали по высоте. Проверьте зазоры и направления осей.');
  return {spherical:false,clock,closing,rod:out.angle,rocker:arm.angle,lengths:records.map(r=>r.len),marks:[a,b,out.pin,d]};
}

/** Store solved joint angles with the driver for clients that only read
 * the ordinary occurrence transforms. No previous frame is needed. */
export function solveLoops(doc:CadAssemblyDocument,joints:Joint[],frame:Resolve){
  const updates=new Map<Joint,Joint>(),used=new Set<CadMateId>();
  for(const driver of joints){
    if(driver.parameters.loop===undefined)continue;
    const group=linkedBars(doc,driver);
    const result=solveLoop(doc,barSpec(doc,driver),frame);
    const angles=[driver.parameters.values.angle,result.rod,result.rocker];
    for(const [i,m] of group.entries()){
      const p=m.parameters;
      if(used.has(m.id)||m.suppressed!==driver.suppressed||p.kind!=='revolute'||p.drive||
         !validPose(p.offset)||!samePose(p.offset,neutral()))
        throw Error('Четырёхзвенник требует трёх независимых вращательных соединений.');
      used.add(m.id);
      const clock=i?0:result.clock,angle=angles[i]!;
      // Math.atan2 and trigonometry may differ by a few ulps between
      // engines. Accept sub-nanodegree noise when reopening a saved pose.
      if(Math.abs(clock-(p.clock??0))>1e-10||Math.abs(p.values.angle!-angle)>1e-10){
        updates.set(m,{...m,parameters:{...p,clock,values:{...p.values,angle}}});
      }
    }
  }
  return updates.size?doc.mates.map(m=>updates.get(m as Joint)??m):doc.mates;
}
