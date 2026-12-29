import {withWasmScope,type WasmScope} from '../../vendor/toubkal/src/utils/WasmScope';
import type {CadTransform} from '../contracts/document';
import {tolerance,type Contact} from '../contracts/assemblyInspection';
import {shapeBounds,shapeMass} from './ShapeAnalysis';

type Box=ReturnType<typeof shapeBounds>;
export function place(oc:any,scope:WasmScope,local:any,pose:CadTransform){
  const [x,y,z,w]=pose.rotationQuaternion,[a,b,c]=pose.translation;
  const t=scope.keep(new oc.gp_Trsf_1());
  t.SetValues(1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w),a,
              2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w),b,
              2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y),c);
  // A direct isometry is just a new location. The geometry is shared.
  const transform=scope.keep(new oc.BRepBuilderAPI_Transform_2(local,t,false));
  if(!transform.IsDone())throw Error('Не удалось совместить координаты деталей');
  const shape=scope.keep(transform.Shape());
  return {shape,box:shapeBounds(oc,shape)};
}
type Pair=Pick<Contact,'gap'|'volume'>;
export function boxDistance(a:Box,b:Box){
  return Math.hypot(Math.max(0,a.minX-b.maxX,b.minX-a.maxX),Math.max(0,a.minY-b.maxY,b.minY-a.maxY),
    Math.max(0,a.minZ-b.maxZ,b.minZ-a.maxZ));
}

/** A bounding box can only rule out a collision. Even complete containment
 * must be checked before using the surface distance (e.g. pin and sleeve). */
export function measureContact(oc:any,a:any,b:any,overlap:boolean,clearance:number):Pair|undefined{
  return withWasmScope(scope=>{
    if(overlap){
      const common=scope.keep(new oc.BRepAlgoAPI_Common_3(a,b,scope.keep(new oc.Message_ProgressRange_1())));
      if(!common.IsDone())throw Error('Не удалось вычислить общую часть деталей');
      const {volume}=shapeMass(oc,scope.keep(common.Shape()),true,false);
      if(!Number.isFinite(volume)||volume< -1e-9)throw Error('Некорректный объём пересечения');
      if(volume>1e-9)return {volume,gap:0};
    }
    const distance=scope.keep(new oc.BRepExtrema_DistShapeShape_1());
    distance.LoadS1(a);distance.LoadS2(b);
    distance.Perform(scope.keep(new oc.Message_ProgressRange_1()));
    if(!distance.IsDone()||!Number.isFinite(distance.Value()))throw Error('Не удалось проверить зазор деталей');
    const gap=distance.Value();
    return gap<=clearance+tolerance?{volume:0,gap}:undefined;
  });
}

/** For moving parts with constant orientation, find the interval with
 * overlapping bounds. A narrow obstruction can fit between regular samples.
 * These are extra test positions, never a proof of continuous separation. */
export function translationWindow(a:Box,b:Box,delta:number[]){
  let lo=0,hi=1;
  for(const [i,k] of (['X','Y','Z'] as const).entries()){
    const low=b['min'+k as keyof Box]-a['max'+k as keyof Box];
    const high=b['max'+k as keyof Box]-a['min'+k as keyof Box];
    if(Math.abs(delta[i])<1e-12){
      if(low>0||high<0)return;
    }else{
      const p=low/delta[i],q=high/delta[i];
      lo=Math.max(lo,Math.min(p,q));hi=Math.min(hi,Math.max(p,q));
    }
    if(hi<lo)return;
  }
  return {lo,hi};
}
