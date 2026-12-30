import type {CadPartDocument} from './document';
import type {CadSketchPlaneFrame} from './sketchWorkplane';
import {add,sub,dot,scale,type V} from './construction/geometry';
import {construct,type Construction} from './construction';
import {datums} from './construction/datums';

export type PrismLimits={backDistance?:number;slopeU?:number;slopeV?:number;endPlane?:string};
export type PrismStop={origin:V;normal?:V;name:string;id:string};
export function prismStop(c:Construction):PrismStop|undefined{
  const {name,id}=c;
  if(c.sketchId||c.link||c.shellMate||!Object.hasOwn(datums,c.tool))return;
  const g=construct(c.tool,c.values);
  if(g.plane)return {id,name,origin:g.plane.origin,normal:g.plane.normal};
  if(g.points?.length===1&&!g.paths.length)return {id,name,origin:g.points[0]};
}
export function readLimits(p:Record<string,unknown>):PrismLimits{
  const {endPlane,backDistance=0,slopeU=0,slopeV=0}=p;
  if(typeof backDistance!=='number'||typeof slopeU!=='number'||typeof slopeV!=='number'||
    !Number.isFinite(backDistance)||backDistance<0||backDistance>1e6||
    !(Math.abs(slopeU)<=100&&Math.abs(slopeV)<=100)||endPlane!==undefined&&(typeof endPlane!=='string'||!endPlane))
    throw Error('Проверьте вторую сторону, направление и границу выдавливания.');
  if((backDistance||endPlane)&&p.symmetric)throw Error('Для разных сторон отключите симметрию.');
  return {...backDistance?{backDistance}:{},...slopeU?{slopeU}:{},...slopeV?{slopeV}:{},...endPlane?{endPlane}:{}};
}

export function prismVector(frame:CadSketchPlaneFrame,p:PrismLimits){
  return add(frame.normal,add(scale(frame.u,p.slopeU??0),scale(frame.v,p.slopeV??0)));
}

export function stopOf(part:CadPartDocument,id:string){
  const item=part.constructions?.find(c=>c.id===id);
  const stop=item&&prismStop(item);
  if(!stop)throw Error('Плоскость или точка окончания выдавливания больше не найдена.');
  return stop;
}

export function prismHeight(stop:PrismStop,frame:CadSketchPlaneFrame,axis:V){
  const n=stop.normal??frame.normal,k=dot(axis,n);
  if(Math.abs(k)<1e-7)throw Error('Направление выдавливания параллельно границе.');
  const d=dot(sub(stop.origin,frame.origin),n);
  return (u:number,v:number)=>(d-u*dot(frame.u,n)-v*dot(frame.v,n))/k;
}
