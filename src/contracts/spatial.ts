/** Right-handed bases. Vectors are the local axes expressed in model space. */
export type V3=[number,number,number];
export type Basis=[V3,V3,V3];
export type Frame={origin:V3;axes:Basis};
export type Pattern={count:number;stride:number} & (
  {kind:'linear';step:V3}|{kind:'circular';origin:V3;axis:V3;angle:number;even?:boolean}
);
export const identity:Basis=[[1,0,0],[0,1,0],[0,0,1]];
export const floor:Frame={origin:[0,0,0],axes:identity};
export const plus=(a:V3,b:V3):V3=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
export const times=(a:V3,n:number):V3=>[a[0]*n,a[1]*n,a[2]*n];
export const minus=(a:V3,b:V3)=>plus(a,times(b,-1));
export const dot=(a:V3,b:V3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const cross=(a:V3,b:V3):V3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const unit=(a:V3)=>times(a,1/Math.hypot(...a));
export const project=(a:Basis,v:V3):V3=>[dot(a[0],v),dot(a[1],v),dot(a[2],v)];
export const apply=(a:Basis,v:V3)=>plus(plus(times(a[0],v[0]),times(a[1],v[1])),times(a[2],v[2]));
export const compose=(a:Basis,b:Basis)=>b.map(v=>apply(a,v)) as Basis;
export const world=(f:Frame,v:V3)=>plus(f.origin,apply(f.axes,v));
export function spin(axis:V3,degrees:number):Basis {
  const r=degrees*Math.PI/180,c=Math.cos(r),s=Math.sin(r);
  return identity.map(v=>plus(plus(times(v,c),times(cross(axis,v),s)),times(axis,(1-c)*dot(axis,v)))) as Basis;
}
export const orientation=(p:{basis?:Basis;angle:number})=>compose(p.basis??identity,spin(identity[2],p.angle));
export function faceFrame(origin:V3,normal:V3):Frame {
  const z=unit(normal);
  const x=unit(cross(Math.abs(z[2])>.999?identity[1]:identity[2],z));
  return {origin,axes:[x,cross(z,x),z]};
}
export const vectorOK=(v:V3)=>Array.isArray(v)&&v.length===3&&v.every(n=>Number.isFinite(n)&&Math.abs(n)<=1e6);
export const axisOK=(v:V3)=>vectorOK(v)&&Math.abs(dot(v,v)-1)<1e-7;
export function frameOK(b:Basis){
  return Array.isArray(b)&&b.length===3&&b.every(axisOK)&&Math.abs(dot(b[0],b[1]))<1e-7&&
    Math.hypot(...minus(cross(b[0],b[1]),b[2]))<1e-7;
}
export function checkPattern(p:Pattern,length:number){
  if(!p||!Number.isInteger(p.count)||p.count<2||p.count>64||!Number.isInteger(p.stride)||p.stride<1||
     p.stride*p.count!==length||!(p.kind==='linear'?vectorOK(p.step)&&Math.hypot(...p.step)>1e-6:
       p.kind==='circular'&&vectorOK(p.origin)&&axisOK(p.axis)&&(p.even===undefined||typeof p.even==='boolean')&&Number.isFinite(p.angle)&&Math.abs(p.angle)<=360&&Math.abs(p.angle%360)>1e-6))
    throw Error('Проверьте параметры массива');
}
