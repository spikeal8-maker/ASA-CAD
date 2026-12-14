import type {CadDraftId} from './ids';
import type {Clip} from './curveClip';
import {distance,type Point,type DraftGeometry as G} from './drafting';
import {add,delta,dot,normal,unit,eps,tau,midpoint} from './curveBase';

export const curveNames={bezier:'Безье',splinePoints:'Сплайн по точкам',splinePoles:'Сплайн по полюсам',
  conic:'Коническая кривая',ellipseArc:'Дуга эллипса',ellipsePara:'Эллипс в параллелограмме',
  ellipseCenterPara:'Сопряжённые полудиаметры',ellipseFit:'Эллипс по точкам',ellipseTilt:'Эллипс по осям'};
export type CurveMode=keyof typeof curveNames;
export type CurvePlan={rules?:import('./curveControls').ControlRule[];kind:'curve';clip?:Clip;secondClip?:Clip;gap?:boolean;loop?:boolean;entry?:CadDraftId;exit?:CadDraftId;mode:CurveMode;controls:Point[];weights?:number[];lo:number;hi:number};
export function isCurve(key:string):key is CurveMode{return Object.hasOwn(curveNames,key);}
const times=(p:Point,n:number):Point=>[p[0]*n,p[1]*n];
const det=(u:Point,v:Point)=>u[0]*v[1]-u[1]*v[0];
export function evaluator(s:CurvePlan){
  const {mode,controls:pts,lo,hi,weights}=s;
  const [a,b,c,d]=pts;
  const n=mode==='splinePoles'?5:['bezier','splinePoints','ellipseArc','ellipseFit'].includes(mode)?4:3;
  if(!isCurve(mode)||!Number.isFinite(lo)||!Number.isFinite(hi)||!(lo>=0&&hi>lo&&(hi<=1||s.loop&&mode.startsWith('ellipse')&&mode!=='ellipseArc'&&lo<1&&hi-lo<1))||
    pts.length!==n||pts.some(p=>p.length!==2||!p.every(Number.isFinite))||
    weights&&(weights.length!==n||weights.some(w=>!Number.isFinite(w)||w<=0)))
    throw Error('Проверьте точки, веса и границы кривой');
  const rational=(basis:number[]):Point=>{
    const f=basis.map((v,i)=>v*(weights?.[i]??1)),sum=f.reduce((a,b)=>a+b,0);
    const component=(i:number)=>f.reduce((x,k,j)=>x+k*pts[j][i],0)/sum;
    return [component(0),component(1)];
  };
  if(mode==='splinePoles')return (t:number)=>{
    const x=3*t,j=Math.min(2,Math.floor(x)),v=x-j,u=1-v;
    if(j===0)return rational([u*u,2*u*v+v*v/2,v*v/2,0,0]);
    if(j===1)return rational([0,u*u/2,.5+u*v,v*v/2,0]);
    return rational([0,0,u*u/2,2*u*v+u*u/2,v*v]);
  };
  if(mode==='bezier'||mode==='conic')return (t:number)=>{
    const u=1-t;
    return mode==='conic'?rational([u*u,2*u*t,t*t]):rational([u**3,3*t*u*u,3*t*t*u,t**3]);
  };
  if(mode==='splinePoints')return (t:number):Point=>{
    const j=Math.min(2,Math.floor(3*t)),v=t*3-j;
    const c=(k:number)=>{
      const x=pts[j][k],y=pts[j+1][k];
      const l=(y-pts[Math.max(0,j-1)][k])/2,r=(pts[Math.min(3,j+2)][k]-x)/2;
      return x+(y-x)*v*v*(3-2*v)+v*(1-v)*((1-v)*l-v*r);
    };
    return [c(0),c(1)];
  };
  if(distance(a,b)<eps)throw Error('Нужны разные точки');
  let o=a,u=delta(a,b);
  const normalAxis=unit(normal(a,b));
  let v=times(normalAxis,Math.abs(dot(normalAxis,delta(a,c))));
  if(mode==='ellipsePara'){
    o=midpoint(a,c);u=delta(o,midpoint(a,b));v=delta(o,midpoint(b,c));
  }
  if(mode==='ellipseCenterPara')v=delta(b,c);
  if(mode==='ellipseFit'){
    v=delta(a,c);
    const q=delta(a,d),x=det(q,v)/det(u,v),y=det(u,q)/det(u,v);
    const k=(1-x*x-y*y)/(2*x*y);
    if(!(Math.abs(k)<1-eps))throw Error('Точки не определяют единственный эллипс');
    v=times(delta(times(u,k),v),1/Math.sqrt(1-k*k));
  }
  if(Math.abs(det(u,v))<eps)throw Error('Точки должны лежать вне одной прямой');
  const span=mode==='ellipseArc'?(Math.atan2(det(u,delta(o,d)),det(delta(o,d),v))+tau)%tau:tau;
  if(span<eps)throw Error('Укажите другое направление');
  return (t:number)=>add(o,add(times(u,Math.cos(span*t)),times(v,Math.sin(span*t))));
}
export function curveShape(s:CurvePlan):G{
  const at=evaluator(s);
  const count=s.mode.startsWith('ellipse')?128:96;
  return {type:'polyline',style:'main',points:Array.from({length:count+1},(_,i)=>at(s.lo+(s.hi-s.lo)*i/count))};
}