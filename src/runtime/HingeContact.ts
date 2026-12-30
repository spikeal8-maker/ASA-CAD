import {withWasmScope} from '../../vendor/toubkal/src/utils/WasmScope';
import type {CadAssemblyDocument} from '../contracts/document';
import {isJoint,jointFrame} from '../contracts/assemblyJoints';
import {composePose,inverse,rotate} from '../contracts/jointTransforms';
import {cross,minus} from '../contracts/spatial';
import {tolerance,type Position,type Travel} from '../contracts/assemblyInspection';
import {shapeBounds} from './ShapeAnalysis';
import {boxDistance,measureContact,place} from './AssemblyContact';

type Body={local:any;i:number};
/** Conservative advancement for an actuated hinge against fixed geometry.
 * A point at radius r cannot move faster than r * |angular velocity|. At
 * separation d we can therefore skip d / speed with no untested crossing.
 * This bound does not apply to a passive link driven by another hinge. */
export function hingeContact(oc:any,doc:CadAssemblyDocument,bodies:Body[],at:(t:number)=>Position,travel:Travel){
  if(travel.axis!=='angle')return;
  const joints=doc.mates.filter(isJoint).filter(m=>!m.suppressed);
  const hinge=joints.find(m=>m.id===travel.id);
  if(!hinge||hinge.parameters.kind!=='revolute')return;
  const [base,tip]=hinge.occurrenceIds;
  // Only accept a fixed axis. A component with no incoming joint has a
  // constant transform during this inspection, even if not marked fixed.
  const movable=new Set(joints.map(m=>m.occurrenceIds[1]));
  const stationary=bodies.filter(b=>!movable.has(doc.occurrences[b.i].id));
  const arm=bodies.find(b=>doc.occurrences[b.i].id===tip);
  if(!arm||movable.has(base)||!stationary.length)return;
  const parent=doc.occurrences.find(o=>o.id===base)!;
  const pivot=composePose(parent.transform,jointFrame(parent,hinge.parameters.base));
  const axis=rotate(pivot.rotationQuaternion,[0,0,1]);
  const start=at(0).poses;
  const samples=new Set<number>();
  let incomplete=false,checks=0;
  withWasmScope(s=>{
    const local=shapeBounds(oc,arm.local);
    const box=place(oc,s,arm.local,start[arm.i]).box;
    // Projection onto the hinge axis is invariant throughout the turn.
    const span=(b:typeof box)=>{
      const ends=[[b.minX,b.maxX],[b.minY,b.maxY],[b.minZ,b.maxZ]];
      const at=(k:number)=>axis.reduce((sum,v,i)=>sum+v*ends[i][v<0?1-k:k],0);
      return [at(0),at(1)];
    };
    const [low,high]=span(box);
    let radius=0;
    for(const x of [box.minX,box.maxX])for(const y of [box.minY,box.maxY])for(const z of [box.minZ,box.maxZ]){
      radius=Math.max(radius,Math.hypot(...cross(minus([x,y,z],[...pivot.translation]),axis)));
    }
    const speed=radius*Math.abs(travel.to-travel.from)*Math.PI/180;
    if(!Number.isFinite(speed)||speed<=tolerance)return;
    for(const fixed of stationary){
      const placed=place(oc,s,fixed.local,start[fixed.i]);
      const [min,max]=span(placed.box);
      if(min>high+tolerance||max<low-tolerance)continue;

      let t=0,n=0;
      while(t<1){
        if(++n>256||++checks>2048){incomplete=true;break;}
        const gap=withWasmScope(scope=>{
          // Work in the moving link's local frame. Bounds provide an
          // independent lower bound even for nearly coplanar caps.
          const pose=composePose(inverse(at(t).poses[arm.i]),start[fixed.i]);
          const other=place(oc,scope,fixed.local,pose);
          const lower=boxDistance(local,other.box);
          return Math.max(lower,measureContact(oc,arm.local,other.shape,false,Infinity)!.gap);
        });
        if(gap<=tolerance){
          samples.add(t);
          // Keep the limiting position and test for actual material overlap
          // directly after it. Pure grazing contact has no common volume.
          if(t>0)samples.add(Math.min(1,t+Math.min(1e-4,.001/speed)));
          break;
        }
        t+=gap/speed;
      }
    }
  });
  return {samples,incomplete,checks,arm:arm.i,stationary:stationary.map(b=>b.i)};
}
