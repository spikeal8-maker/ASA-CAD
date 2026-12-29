import type {OpenCascadeShapeView} from './OpenCascadeMeasure';
import type {CollisionReport,SurfaceReport} from '../contracts/measurement';
import {withWasmScope} from '../../vendor/toubkal/src/utils/WasmScope';
import {shapeBounds,shapeMass} from './ShapeAnalysis';

/** Bounding boxes only reject pairs. A positive common volume, including full
 * containment, is always established on the two native (trimmed) solids. */
export function checkInterference({oc,shape}:OpenCascadeShapeView):CollisionReport{
  return withWasmScope(scope=>{
    const bodies:Array<{solid:any;box:ReturnType<typeof shapeBounds>}>=[];
    const pairs:CollisionReport['pairs']=[];
    const kinds=oc.TopAbs_ShapeEnum;
    const it=scope.keep(new oc.TopExp_Explorer_2(shape,kinds.TopAbs_SOLID,kinds.TopAbs_SHAPE));
    let candidates=0;
    for(;it.More();it.Next()){
      const solid=scope.keep(it.Current());
      const box=shapeBounds(oc,solid);
      for(const [index,other] of bodies.entries()){
        const b=other.box;
        if(box.minX>=b.maxX||box.maxX<=b.minX||box.minY>=b.maxY||box.maxY<=b.minY||box.minZ>=b.maxZ||box.maxZ<=b.minZ)continue;
        if(++candidates>200)throw Error('Больше 200 возможных пересечений. Уменьшите число тел для проверки.');
        const mass=withWasmScope(s=>{
          const progress=s.keep(new oc.Message_ProgressRange_1());
          const common=s.keep(new oc.BRepAlgoAPI_Common_3(solid,other.solid,progress));
          if(!common.IsDone())throw Error('Не удалось вычислить пересечение тел.');
          return shapeMass(oc,s.keep(common.Shape()),true);
        });
        if(!Number.isFinite(mass.volume))throw Error('Не удалось измерить пересечение тел.');
        if(mass.volume>1e-9)pairs.push({a:index+1,b:bodies.length+1,volume:mass.volume,center:mass.centerOfMass});
      }
      bodies.push({solid,box});
    }
    return {solids:bodies.length,pairs};
  });
}

/** D2 evaluates both fundamental forms on the actual trimmed B-Rep at the
 * surface nodes. UV is normalized independently per face. At singular poles
 * shift the derivative probe inwards, retaining the original world position. */
export function inspectSurface({oc,shape}:OpenCascadeShapeView):SurfaceReport{
  const xyz:number[]=[],normals:number[]=[],uv:number[]=[],curvature:number[]=[],indices:number[]=[];
  let singular=0;
  withWasmScope(scope=>{
    const b=shapeBounds(oc,shape);
    const tolerance=Math.max(.01,Math.hypot(b.maxX-b.minX,b.maxY-b.minY,b.maxZ-b.minZ)*.002);
    scope.keep(new oc.BRepMesh_IncrementalMesh_2(shape,tolerance,false,.2,false));
    const kinds=oc.TopAbs_ShapeEnum;
    const it=scope.keep(new oc.TopExp_Explorer_2(shape,kinds.TopAbs_FACE,kinds.TopAbs_SHAPE));
    const vec=()=>scope.keep(new oc.gp_Vec_1());
    const point=scope.keep(new oc.gp_Pnt_1()),u=vec(),v=vec(),uu=vec(),vv=vec(),uv2=vec();
    for(;it.More();it.Next())withWasmScope(s=>{
      const face=s.keep(oc.TopoDS.Face_1(s.keep(it.Current())));
      const location=s.keep(new oc.TopLoc_Location_1());
      const handle=s.keep(oc.BRep_Tool.Triangulation(face,location,0));
      if(handle.IsNull()||!handle.get().HasUVNodes())throw Error('Нет параметров поверхности. Проверьте геометрию грани.');
      const poly=handle.get(),base=xyz.length/3,reverse=face.Orientation_1()===oc.TopAbs_Orientation.TopAbs_REVERSED;
      const ad=s.keep(new oc.BRepAdaptor_Surface_2(face,true));
      const a=ad.FirstUParameter(),c=ad.LastUParameter(),d=ad.FirstVParameter(),e=ad.LastVParameter();
      if(base+poly.NbNodes()>200000)throw Error('Для этой проверки выберите деталь до 200 тысяч узлов.');
      for(let i=1;i<=poly.NbNodes();i++){
        const pair=poly.UVNode(i),x=pair.X(),y=pair.Y();
        pair.delete();
        uv.push((x-a)/(c-a),(y-d)/(e-d));
        ad.D2(x,y,point,u,v,uu,vv,uv2);
        xyz.push(point.X(),point.Y(),point.Z());
        if(u.Magnitude()*v.Magnitude()<1e-10)
          ad.D2(x+((a+c)/2-x)*1e-6,y+((d+e)/2-y)*1e-6,point,u,v,uu,vv,uv2);
        const n=u.Crossed(v);
        try{
          const den=n.SquareMagnitude();
          if(den<1e-22){curvature.push(0);normals.push(0,0,1);singular++;continue;}
          n.Normalize();
          if(reverse)n.Reverse();
          normals.push(n.X(),n.Y(),n.Z());
          const L=uu.Dot(n),M=uv2.Dot(n),N=vv.Dot(n);
          const H=(v.Dot(v)*L-2*u.Dot(v)*M+u.Dot(u)*N)/(2*den);
          const K=(L*N-M*M)/den;
          // Larger absolute principal curvature gives the smallest local radius.
          const k=Math.abs(H)+Math.sqrt(Math.max(0,H*H-K));
          if(!Number.isFinite(k))throw Error('Не удалось вычислить кривизну поверхности.');
          curvature.push(k);
        }finally{n.delete();}
      }
      for(let i=1;i<=poly.NbTriangles();i++){
        const t=poly.Triangle(i);
        try{for(const k of (reverse?[2,1,3]:[1,2,3]))indices.push(base+t.Value(k)-1);}
        finally{t.delete();}
      }
    });
  });
  if(!indices.length)throw Error('Нет граней для анализа.');
  return {positions:new Float32Array(xyz),normals:new Float32Array(normals),uv:new Float32Array(uv),
    indices:new Uint32Array(indices),curvature:new Float32Array(curvature),singular};
}
