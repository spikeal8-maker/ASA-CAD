import type {CadRenderModel} from '../contracts/render';
import type {CadSketchPlaneFrame} from '../contracts/sketchWorkplane';
import type {ShapeInput} from '../contracts/sketchShapes';
import type {CadPoint2} from '../contracts/sketch';
import {dot,sub} from '../contracts/construction/geometry';
import {angle,dist,tau,type Edge} from './SketchShapeMath';
import {onSketch} from './SketchSurfaceCurves';
import {shapeGeometry} from './SketchShapeGeometry';

/** Accept only a complete visible span of a real circular B-Rep edge parallel
 * to the sketch. In particular never fit circles through polygon corners,
 * incomplete occlusion intervals, or the ellipse of a tilted cylinder. */
export function projectedCurves(input:ShapeInput,model:CadRenderModel,plane:CadSketchPlaneFrame,index:number){
  const edges=shapeGeometry(input);
  if(input.mode==='sketch.spun')return edges;
  const meshes=index<0?model.meshes:model.meshes.slice(index,index+1);
  const out:Edge[]=[],used=new Set<number>();
  const marks={role:input.mode,construction:!!input.construction};
  for(const mesh of meshes)for(const edge of mesh.circles??[]){
    const sign=dot(edge.normal,plane.normal);
    if(Math.abs(sign)<1-1e-10)continue;
    if(input.mode!=='sketch.project'&&Math.abs(dot(sub(edge.center,plane.origin),plane.normal))>1e-6)continue;
    const center=onSketch(edge.center,plane),r=edge.radius;
    const tol=1e-6*Math.max(1,r,Math.abs(center[0]),Math.abs(center[1]));
    if(tol>r*.001)continue;
    const full=edge.sweep>=tau-1e-6;
    const start=angle(center,onSketch(sign>0?edge.start:edge.end,plane));
    const key=(p:CadPoint2)=>(angle(center,p)-start+tau)%tau;
    const intervals:[number,number][]=[],take:number[]=[];
    for(const [i,e] of edges.entries()){
      if(used.has(i)||e.type!=='line')continue;
      const {from,to}=e.data;
      if(Math.abs(dist(center,from)-r)>tol||Math.abs(dist(center,to)-r)>tol)continue;
      let a=key(from),b=key(to);
      const eps=tol/r*3;
      if(a>tau-eps)a=0;
      if(b>tau-eps)b=0;
      if(a>b)[a,b]=[b,a];
      if(b-a>Math.PI){
        if(!full&&a>eps)continue;
        intervals.push([b,tau]);
        if(a>eps)intervals.push([0,a]);
      }else{
        if(b>edge.sweep+eps)continue;
        intervals.push([a,b]);
      }
      take.push(i);
    }
    if(take.length<(full?6:2))continue;
    let end=0;
    for(const [lo,hi] of intervals.sort((a,b)=>a[0]-b[0])){
      if(lo>end+3*tol/r)break;
      end=Math.max(end,hi);
    }
    if(Math.abs(end-edge.sweep)>3*tol/r)continue;
    take.forEach(i=>used.add(i));
    out.push(full?{type:'circle',data:{...marks,center,diameter:2*r}}:
      {type:'arc',data:{...marks,center,radius:r,startAngle:start,endAngle:start+edge.sweep}});
  }
  return [...edges.filter((_,i)=>!used.has(i)),...out];
}
