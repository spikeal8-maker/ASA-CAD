import type {CadTransform} from './document';
import type {FourBarSpec} from './fourBar';
import {composePose as pose,inverse,rotate,spinAbout} from './jointTransforms';
import {cross,dot,minus,plus,times,unit,type V3} from './spatial';

const degrees=(n:number)=>n*180/Math.PI;
const wrap=(n:number)=>(n+540)%360-180;
const around=(v:V3)=>degrees(Math.atan2(v[1],v[0]));
const axis=(p:CadTransform)=>rotate(p.rotationQuaternion,[0,0,1]);
const shift=(z:number,a:number):CadTransform=>({translation:[0,0,z],rotationQuaternion:spinAbout(2,a)});

/** On each link the intersection of its two axes lies z0 along the first
 * datum and z1 along the second. Skew pairs must never be projected flat. */
function link(t:CadTransform){
  const n=axis(t),[x,y,z]=t.translation;
  const r=n[0]**2+n[1]**2;
  if(r<1e-12)throw Error('Для сферического механизма нужны непараллельные оси каждого звена');
  const z1=-(n[0]*x+n[1]*y)/r;
  if(Math.hypot(x+z1*n[0],y+z1*n[1])>1e-6)throw Error('Оси звена не пересекаются');
  return {t,n,z0:z+z1*n[2],z1};
}

/** B and D constrain the common axis C to two small circles on the unit
 * sphere. Intersect the two planes, then the sphere, in datum A. */
export function sphericalLoop(s:FourBarSpec,frames:CadTransform[],fit:boolean){
  const links=frames.map(link),[ground,crank,rod,rocker]=links;
  const [ga,gb,gd,gc]=s.gaps;
  const closing=rocker.z1-rod.z1;
  const gaps=[ground.z0-crank.z0,crank.z1-rod.z0,ground.z1-rocker.z0,closing];
  if(gaps.some((gap,i)=>(i!==3||!fit)&&Math.abs(gap-s.gaps[i])>1e-6))
    throw Error('Оси должны сходиться в общем центре. Зазоры A, B, D, C — '+gaps.map(g=>+g.toFixed(7)).join(' · '));
  const clock=wrap(around(ground.n)-around(crank.n));
  const a=shift(ga,s.angle+clock),b=pose(a,crank.t),d=ground.t;
  const u=axis(b),v=axis(d),normal=cross(u,v),det=dot(normal,normal);
  if(det<1e-12)throw Error('Оси B и D совпали. Измените угол.');
  const p=rod.n[2],q=rocker.n[2],k=dot(u,v);
  const mid=plus(times(u,(p-k*q)/det),times(v,(q-k*p)/det));
  const h2=1-dot(mid,mid);
  if(h2< -1e-10)throw Error('Сферические звенья не замыкаются при этом угле');
  if(h2<1e-12)throw Error('Мёртвая точка сферического механизма');
  const c=plus(mid,times(unit(normal),s.side*Math.sqrt(h2)));
  function direct(o:CadTransform,end:typeof rod,gap:number){
    const angle=wrap(around(rotate(inverse(o).rotationQuaternion,c))-around(end.n));
    const pin=pose(pose(o,shift(gap,angle)),end.t);
    return {angle,pin};
  }
  const out=direct(b,rod,gb),arm=direct(d,rocker,gd);
  const check=pose(arm.pin,shift(fit?closing:gc,0));
  if(Math.hypot(...minus(axis(out.pin),axis(check)))>1e-7||
      Math.hypot(...minus([...out.pin.translation],[...check.translation]))>1e-6)
    throw Error('Не удалось совместить ось C. Проверьте направления осей.');
  return {spherical:true,clock,closing,rod:out.angle,rocker:arm.angle,
    lengths:links.map(l=>degrees(Math.atan2(Math.hypot(l.n[0],l.n[1]),l.n[2]))),marks:[a,b,out.pin,d]};
}
