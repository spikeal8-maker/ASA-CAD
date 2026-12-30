import type {CadPartDocument} from '../contracts/document';
import {prismHeight,prismVector,readLimits,stopOf} from '../contracts/PrismLimits';
import type {CadSketchPlaneFrame} from '../contracts/sketchWorkplane';
import type {CadSketchProfile} from '../application/SketchProfile';
import {scale} from '../contracts/construction/geometry';
import {shapeVolume} from './ShapeAnalysis';
import {profilePrism} from './OpenCascadeProfileSolid';
import {planeTrim} from './PlaneTrim';

export function limitedPrism(oc:any,part:CadPartDocument,profile:CadSketchProfile[],frame:CadSketchPlaneFrame,
  p:Record<string,unknown>,distance:number){
  const limits=readLimits(p);
  const axis=prismVector(frame,limits),sign=p.reverse?-1:1,back=limits.backDistance??0;
  if(!limits.endPlane)
    return profilePrism(oc,profile,frame,p.symmetric?-distance/2:p.reverse?-distance:-back,distance+back,axis);
  const stop=stopOf(part,limits.endPlane);
  const height=prismHeight(stop,frame,axis);
  let min=Infinity,max=-Infinity;
  const test=(x:number,y:number)=>{
    const h=height(x,y)*sign;
    min=Math.min(min,h);max=Math.max(max,h);
  };
  // Find the actual extrema of linear height over the rounded boundaries.
  // Never rely on display deflection to size the trimming prism.
  const bias=height(0,0),angle=Math.atan2(height(0,1)-bias,height(1,0)-bias);
  for(const {outer} of profile){
    for(const point of outer.outline)test(...point);
    const round=(c:readonly[number,number],r:number,t:number)=>test(c[0]+r*Math.cos(t),c[1]+r*Math.sin(t));
    for(const t of [angle,angle+Math.PI]){
      if(outer.circle)round(outer.circle.center,outer.circle.radius,t);
      for(const s of outer.segments)if(s.kind==='arc'){
        const side=([x,y]:readonly[number,number])=>(s.to[0]-s.from[0])*(y-s.from[1])-(s.to[1]-s.from[1])*(x-s.from[0]);
        if(side(s.mid)*side([s.center[0]+s.radius*Math.cos(t),s.center[1]+s.radius*Math.sin(t)])>=0)
          round(s.center,s.radius,t);
      }
    }
  }
  if(!(min>1e-6&&max<=1e6))throw Error('Граница должна быть за всем профилем. Проверьте направление и наклон.');
  const length=max+(stop.normal ? .01:0);
  const prism=profilePrism(oc,profile,frame,p.reverse?-length:-back,length+back,axis);
  if(!stop.normal)return prism;
  const owned:any[]=[prism],keep=(x:any)=>{owned.push(x);return x;};
  try{
    const result=planeTrim(oc,prism,stop.origin,stop.normal,scale(axis,sign),keep);
    try{
      if(result.IsNull()||!(shapeVolume(oc,result,true)>1e-8)||!keep(new oc.BRepCheck_Analyzer(result,true,false)).IsValid_2())
        throw Error('Граница выдавливания не даёт замкнутого тела.');
      return result;
    }catch(e){result.delete();throw e;}
  }finally{for(const x of owned.reverse())x.delete();}
}
