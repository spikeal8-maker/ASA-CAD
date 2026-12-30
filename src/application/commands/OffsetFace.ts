import type {CadCommandAvailability,CadCommandMap,CadCommandResult} from '../../contracts/commands';
import type {CadPartDocument} from '../../contracts/document';
import {rectangle,stockProfile} from './ProfileReferences';
import {rebindProfileReferences} from './ObjectReferences';
import {objectsOf,type Block} from '../../contracts/objects';
import {originPlaneFrame,type CadPoint3} from '../../contracts/sketchWorkplane';
import {dot,orientation,plus,times,type V3} from '../../contracts/spatial';
import {objectsFeature} from './ObjectsFeature';

type Change=CadCommandMap['feature.offsetFace'];
export interface FaceAxis {
  target:string;
  axis:Change['axis'];
  direction:CadPoint3;
  low:number;
  size:number;
}

function free(item:Block){
  return !item.hidden&&!item.locked&&!item.shape.cut&&item.shape.kind==='box'&&!item.shape.deform;
}

// Only a single unambiguous stock may be edited through the final mesh.
// Stepped profiles and additional solids continue to use local face prisms.
function simpleHistory(part:CadPartDocument){
  return part.features.slice(1).every(f=>{
    if(f.type==='fillet'||f.type==='chamfer')return true;
    if(f.type!=='cut-extrude'||f.parameters.end!=='through-all')return false;
    const sketch=part.sketches.find(s=>s.id===f.parameters.sketchId);
    return sketch?.entities.length===1&&sketch.entities[0].type==='circle';
  });
}

// These are driving coordinates in the original profile / object frame. The
// command never saves a tessellation face index or introduces a second solid.
export function faceAxes(part:CadPartDocument):FaceAxis[]{
  const feature=part.features[0],axes:FaceAxis[]=[];
  const linked=part.features.length>1;
  if(part.units!=='mm'||!feature||feature.suppressed||!part.bodies.some(body=>body.visible)||
    (linked?!simpleHistory(part):part.stableReferences.length>0))return [];
  if(feature.type==='objects'){
    const items=objectsOf(part)??[];
    if(linked&&items.length!==1)return [];
    for(const obj of items){
      if(obj.children||!free(obj))continue;
      const p=obj.shape,base:V3=[p.x,p.y,obj.z],frame=orientation(p);
      for(const axis of [0,1,2] as const){
        const size=[p.width,p.length,p.height][axis],direction=frame[axis];
        axes.push({target:obj.id,axis,direction,low:dot(direction,base)-(axis===2?0:size/2),size});
      }
    }
  }
  if(feature.type==='extrude'){
    const p=feature.parameters,sketch=part.sketches.find(s=>s.id===p.sketchId);
    if(p.endPlane||p.slopeU||p.slopeV)return [];
    if(!sketch||!(sketch.support==='XY'||sketch.support==='XZ'||sketch.support==='YZ'))return [];
    const rect=rectangle(part,sketch);
    if(linked&&!rect)return [];
    const frame=originPlaneFrame(sketch.support as "XY"|"XZ"|"YZ"),d=Number(p.distance);
    const back=Number(p.backDistance??0),size=d+back;
    const low=Number(p.start??(p.symmetric?-size/2:p.reverse?-d:-back));
    axes.push({target:feature.id,axis:2,direction:frame.normal,low,size});
    for(const {low,size,axis} of rect?.spans??[])
      axes.push({target:feature.id,axis,direction:axis===0?frame.u:frame.v,low,size});
  }
  return axes;
}

export function faceAdmission(part:CadPartDocument):CadCommandAvailability{
  return faceAxes(part).length?{enabled:true}:{enabled:false,
    reason:'Нужен брусок ASA 3D или выдавливание на исходной плоскости с доступной гранью'};
}

export function offsetError(axis:FaceAxis,offset:number) {
  if(!Number.isFinite(offset)||Math.abs(offset)<1e-6)return 'Задайте ненулевое смещение в мм';
  if(axis.size+offset<.01||axis.size+offset>100000)return 'Итоговый размер должен быть от 0,01 до 100 000 мм';
}

export function offsetFace(part:CadPartDocument,change:Change):CadCommandResult{
  const {target,axis,side,offset}=change;
  const selected=faceAxes(part).find(item=>item.target===target&&item.axis===axis);
  if(!selected||!(side===1||side===-1))throw Error('Выберите плоскую грань доступного тела');
  const error=offsetError(selected,offset);
  if(error)throw Error(error);
  const feature=part.features[0],size=selected.size+offset;
  const low=selected.low-(side<0?offset:0);
  if(feature.type==='objects'){
    const objects=objectsOf(part)!.map(item=>{
      if(item.id!==target||item.children)return item;
      const p=item.shape;
      const shift=axis===2?(side<0?-offset:0):side*offset/2;
      const [x,y,z]=plus([p.x,p.y,item.z],times(orientation(p)[axis],shift));
      return {...item,z,shape:{...p,x,y,[['width','length','height'][axis]]:size}};
    });
    return objectsFeature(part,{id:'feature.objects',payload:{objects}},'face');
  }
  const previous=part.stableReferences.length?stockProfile(part,feature.parameters):undefined;
  if(previous){
    const center=plus(previous.center,times(previous.axes[axis],side*offset/2));
    const next={...previous,center,size:[...previous.size] as V3};
    next.size[axis]=size;
    rebindProfileReferences(part,previous,next);
  }
  if(axis===2){
    const p=feature.parameters;
    if(p.backDistance&&low<0&&low+size>0){
      p.distance=p.reverse?-low:low+size;
      p.backDistance=p.reverse?low+size:-low;
    }else{
      delete p.backDistance;
      const base=p.symmetric?-size/2:p.reverse?-size:0;
      if(Math.abs(low-base)<1e-9)delete p.start;
      else p.start=low;
      p.distance=size;
    }
  }else{
    const sketch=part.sketches.find(s=>s.id===feature.parameters.sketchId)!;
    const {lines,spans}=rectangle(part,sketch)!;
    const bound=low+size;
    for(const [index,line] of lines.entries()){
      for(const key of ['from','to'] as const){
        const corner=(index+(key==='to'?1:0))%4;
        const high=axis===0?corner===1||corner===2:corner>=2;
        const [x,y]=line.data[key],value=high?bound:low;
        line.data[key]=axis===0?[value,y]:[x,value];
      }
    }
    for(const d of spans[axis].dimensions)d.value=size;
  }
  return {ok:true,changed:true};
}
