import type { CadTransform } from './document';
import { cross, identity, plus, times, unit, vectorOK, type V3 } from './spatial';

type Q=CadTransform['rotationQuaternion'];
export const neutral=():CadTransform=>({translation:[0,0,0],rotationQuaternion:[0,0,0,1]});
export function validPose(t:CadTransform) {
  const q=t?.rotationQuaternion;
  return vectorOK(t?.translation as V3)&&Array.isArray(q)&&q.length===4&&q.every(Number.isFinite)&&
    Math.abs(Math.hypot(...q)-1)<1e-8;
}
function normalized(q:Q):Q {
  const n=Math.hypot(...q);
  if(!Number.isFinite(n)||n<1e-12)throw Error('Не удалось определить ориентацию компонента');
  const clean=(v:number)=>Math.abs(v/n)<1e-14?0:v/n;
  return [clean(q[0]),clean(q[1]),clean(q[2]),clean(q[3])];
}
export function product([a,b,c,d]:Q,[x,y,z,w]:Q):Q {
  return normalized([d*x+a*w+b*z-c*y,d*y-a*z+b*w+c*x,d*z+a*y-b*x+c*w,d*w-a*x-b*y-c*z]);
}
export function spinAbout(axis:0|1|2,degrees:number):Q {
  const half=(degrees%360)*Math.PI/360;
  return [...times(identity[axis],Math.sin(half)),Math.cos(half)];
}
export function rotate([x,y,z,w]:Q,v:V3):V3 {
  const u:V3=[x,y,z],s=times(cross(u,v),2);
  return plus(v,plus(times(s,w),cross(u,s)));
}
export function composePose(a:CadTransform,b:CadTransform):CadTransform {
  return {translation:plus([...a.translation],rotate(a.rotationQuaternion,[...b.translation])),
    rotationQuaternion:product(a.rotationQuaternion,b.rotationQuaternion)};
}
export function inverse(t:CadTransform):CadTransform {
  const [x,y,z,w]=t.rotationQuaternion,q:Q=[-x,-y,-z,w];
  return {translation:rotate(q,times([...t.translation],-1)),rotationQuaternion:q};
}
// Rotate local +Z into the selected direction. At the antipode +X is the
// deterministic roll reference. atan2 avoids cancellation near -Z.
export function frameAt(translation:V3,axis:V3):CadTransform {
  if(!vectorOK(translation)||!vectorOK(axis)||Math.hypot(...axis)<1e-9)
    throw Error('Проверьте координаты и ненулевую ось соединения');
  const [x,y,z]=unit(axis),l=Math.hypot(x,y),a=Math.atan2(l,z)/2;
  const q:Q=l<1e-14?(z<0?[1,0,0,0]:[0,0,0,1]):[-y/l*Math.sin(a),x/l*Math.sin(a),0,Math.cos(a)];
  return {translation,rotationQuaternion:q};
}
/** Preserve the clocking of a datum plane, including a rotated local X axis. */
export function directedFrame(origin:V3,axis:V3,x?:V3){
  const base=frameAt(origin,axis);
  if(!x)return base;
  const [u,v]=rotate(inverse(base).rotationQuaternion,x);
  return {...base,rotationQuaternion:product(base.rotationQuaternion,spinAbout(2,Math.atan2(v,u)*180/Math.PI))};
}
export function samePose(a:CadTransform,b:CadTransform){
  const qa=a.rotationQuaternion,qb=b.rotationQuaternion;
  return a.translation.every((v,i)=>Math.abs(v-b.translation[i])<1e-7)&&
    [1,-1].some(sign=>qa.every((v,i)=>Math.abs(v-sign*qb[i])<1e-8));
}
