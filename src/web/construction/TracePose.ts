import type {CadPoint2 as P} from '../../contracts/sketch';
import {sketchPlaneFrame} from '../../contracts/sketchWorkplane';
import {add,scale,Values} from '../../contracts/construction/geometry';

export type Pose={center:P;width:number;angle:number;opacity:number};
export function initialPose(raw:string[]):Pose{
  const v=new Values(raw);
  return {center:[0,0],width:v.pos(2),angle:v.n(3),opacity:v.pos(4)};
}
export function traceValues(raw:string[],p:Pose){
  const [point,n]=new Values(raw).plane(1),{u,v}=sketchPlaneFrame(n,point);
  const c=add(add(point,scale(u,p.center[0])),scale(v,p.center[1]));
  return [raw[0],c.join(' ')+'; '+n.join(' '),String(p.width),String(p.angle),String(p.opacity)];
}
export function calibrate(p:Pose,points:P[],ratio:number,mm:number):Pose{
  const [[x,y],[u,v]]=points;
  const factor=mm/(p.width*Math.hypot(u-x,(v-y)*ratio));
  const width=p.width*factor;
  if(!Number.isFinite(width)||width<.001||width>1e5)throw Error('Проверьте длину и расстояние между точками');
  // Scale at the first calibration point, so its placement is invariant.
  const a=p.angle*Math.PI/180,dx=(p.width-width)*(x-.5),dy=(p.width-width)*(.5-y)*ratio;
  return {...p,width,center:[p.center[0]+Math.cos(a)*dx-Math.sin(a)*dy,
    p.center[1]+Math.sin(a)*dx+Math.cos(a)*dy]};
}
export type TraceMode='draw'|'position'|'calibrate'|'region'|'pan';
