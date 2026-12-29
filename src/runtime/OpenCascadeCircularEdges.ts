import {withWasmScope} from '../../vendor/toubkal/src/utils/WasmScope';
import {length,mix,sub,unit} from '../contracts/construction/geometry';
import type {CadRenderFaceGroup,CircularEdge} from '../contracts/render';
import type {CadPoint3} from '../contracts/sketchWorkplane';

const coords=(p:any):CadPoint3=>[p.X(),p.Y(),p.Z()];
/** Transient analytic data only. Do not retain native handles or use explorer
 * order for correspondence. Complex imports still have their mesh fallback. */
export function circularEdges(oc:any,shape:any):CircularEdge[]{
  return withWasmScope(scope=>{
    const out:CircularEdge[]=[];
    const seen=scope.keep(new oc.TopTools_IndexedMapOfShape_1());
    const it=scope.keep(new oc.TopExp_Explorer_2(shape,oc.TopAbs_ShapeEnum.TopAbs_EDGE,oc.TopAbs_ShapeEnum.TopAbs_SHAPE));
    for(let i=0;it.More()&&i<4096;i++,it.Next()){
      withWasmScope(s=>{
        const key=s.keep(it.Current());
        if(seen.Contains(key))return;
        seen.Add(key);
        const edge=s.keep(oc.TopoDS.Edge_1(key));
        const c=s.keep(new oc.BRepAdaptor_Curve_2(edge));
        if(c.GetType()!==oc.GeomAbs_CurveType.GeomAbs_Circle)return;
        const circle=s.keep(c.Circle()),axis=s.keep(circle.Axis());
        const a=c.FirstParameter(),b=c.LastParameter();
        if(!(b>a&&b-a<Math.PI*2+1e-6&&circle.Radius()>1e-6))return;
        out.push({center:coords(s.keep(circle.Location())),normal:coords(s.keep(axis.Direction())),
          start:coords(s.keep(c.Value(a))),end:coords(s.keep(c.Value(b))),radius:circle.Radius(),sweep:b-a});
      });
    }
    return out;
  });
}

/** Only unpierced rectangular UV domains can be evaluated without trimming.
 * Check the true surface area so a slot or hole never gets bridged. */
export function revolvedFaces(oc:any,shape:any,groups:CadRenderFaceGroup[]){
  withWasmScope(scope=>{
    const byIndex=new Map(groups.map(g=>[g.faceIndex,g]));
    const it=scope.keep(new oc.TopExp_Explorer_2(shape,oc.TopAbs_ShapeEnum.TopAbs_FACE,oc.TopAbs_ShapeEnum.TopAbs_SHAPE));
    const {GeomAbs_Cone,GeomAbs_Cylinder}=oc.GeomAbs_SurfaceType;
    for(let i=0;it.More();i++,it.Next()){
      const group=byIndex.get(i);
      if(!group||group.count<12)continue;
      withWasmScope(s=>{
        const face=s.keep(oc.TopoDS.Face_1(s.keep(it.Current())));
        const a=s.keep(new oc.BRepAdaptor_Surface_2(face,true));
        if(a.GetType()!==GeomAbs_Cylinder&&a.GetType()!==GeomAbs_Cone)return;
        const t=a.FirstUParameter(),angle=a.LastUParameter()-t,lo=a.FirstVParameter(),hi=a.LastVParameter();
        if(!(angle>0&&angle<=2*Math.PI+1e-6&&hi>lo))return;
        const at=(u:number,v:number)=>coords(s.keep(a.Value(t+u,v)));
        const p=at(0,lo),q=at(0,hi);
        const center=mix(p,at(Math.PI,lo),.5),top=mix(q,at(Math.PI,hi),.5);
        const r=length(sub(p,center)),r2=length(sub(q,top));
        const props=s.keep(new oc.GProp_GProps_1());
        oc.BRepGProp.SurfaceProperties_1(face,props,false,false);
        const expected=(r+r2)*.5*angle*length(sub(q,p));
        if(!(expected>1e-7&&Math.abs(props.Mass()-expected)<expected*1e-7&&Math.max(r,r2)>1e-7))return;
        const u=unit(r>r2?sub(p,center):sub(q,top));
        const v=unit(r>r2?sub(at(Math.PI/2,lo),center):sub(at(Math.PI/2,hi),top));
        group.revolution={center,top,u,v,radii:[r,r2],angle};
      });
    }
  });
}
