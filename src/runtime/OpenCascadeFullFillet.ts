import { captureEdge, captureFace } from '../../vendor/toubkal/src/services/StableRef';
import type { CadFeature, CadPartDocument } from '../contracts/document';
import { fullFilletFrame } from '../contracts/partFillet';
import { dot, plus, times } from '../contracts/spatial';
import { resolveShellReferenceFace } from './OpenCascadeReferenceResolver';
import { shapeVolume } from './ShapeAnalysis';

/** OpenCascade's two-edge blend fails when the intervening strip vanishes.
 * Extrude a half-circle cutter to get one analytic cylindrical face at exact R. */
export function evaluateFullFillet(oc:any, target:any, feature:CadFeature, part:CadPartDocument,
  shapes:ReadonlyMap<string,any>) {
  const owned:any[]=[];
  const keep=(obj:any)=>{owned.push(obj);return obj;};
  const invalid='Нужен прямоугольный торец, смежный с двумя боковыми гранями';
  const edges=(face:any)=>{
    const it=keep(new oc.TopExp_Explorer_2(face,oc.TopAbs_ShapeEnum.TopAbs_EDGE,oc.TopAbs_ShapeEnum.TopAbs_SHAPE));
    const items:any[]=[];
    while(it.More()){items.push(keep(it.Current()));it.Next();}
    return items;
  };
  try {
    const faces=feature.inputReferences.map(id=>{
      const ref=part.stableReferences.find(item=>item.id===id);
      if(!ref)throw Error('Не найдена опорная грань скругления');
      return keep(resolveShellReferenceFace(oc,target,ref,feature.name,shapes));
    });
    const {origin,x,y,z,radius:r,length,end,a,b}=fullFilletFrame(faces.map(face=>captureFace(oc,face,0)));
    const border=edges(faces[end]);
    if(border.length!==4)throw Error(invalid);
    for(const side of [a,b]){
      const common=edges(faces[side]).filter(edge=>border.some(part=>part.IsSame(edge)));
      if(common.length!==1)throw Error(invalid);
      const line=captureEdge(oc,common[0],0);
      if(line?.curve!=='line'||!line.axis||Math.abs(dot(line.axis,z))<1-1e-7||Math.abs(line.length-length)>1e-5)
        throw Error(invalid);
    }
    // End face is x=0, outward positive. Tool overhangs the sides to avoid
    // coplanar Boolean boundaries. The tangent points are at (-R, ±R).
    const margin=Math.max(.001,Math.min(r,length)*1e-4);
    const start=plus(origin,times(z,-length/2-margin));
    const point=(u:number,v:number)=>keep(new oc.gp_Pnt_3(...plus(start,plus(times(x,u),times(y,v)))));
    const first=point(-r,-r),last=point(-r,r);
    const arc=keep(new oc.GC_MakeArcOfCircle_4(first,point(0,0),last));
    const curve=keep(new oc.Handle_Geom_Curve_2(keep(arc.Value()).get()));
    const wire=keep(new oc.BRepBuilderAPI_MakeWire_1());
    const add=(builder:any)=>wire.Add_1(keep(keep(builder).Edge()));
    add(new oc.BRepBuilderAPI_MakeEdge_24(curve));
    const v=r+margin;
    const path=[last,point(-r,v),point(margin,v),point(margin,-v),point(-r,-v),first];
    for(let i=1;i<path.length;i++)add(new oc.BRepBuilderAPI_MakeEdge_3(path[i-1],path[i]));
    const face=keep(new oc.BRepBuilderAPI_MakeFace_15(keep(wire.Wire()),true));
    const vector=keep(new oc.gp_Vec_4(...times(z,length+2*margin)));
    const cutter=keep(new oc.BRepPrimAPI_MakePrism_1(keep(face.Shape()),vector,false,true));
    const cut=keep(new oc.BRepAlgoAPI_Cut_3(target,keep(cutter.Shape()),keep(new oc.Message_ProgressRange_1())));
    if(!cut.IsDone())throw Error(invalid);
    cut.SimplifyResult(true,true,1e-8);
    const result=cut.Shape();
    try {
      const removed=shapeVolume(oc,target)-shapeVolume(oc,result);
      const expected=length*r*r*(2-Math.PI/2);
      if(!Number.isFinite(removed)||removed<=0||Math.abs(removed-expected)>Math.max(1e-7,expected*1e-6)||
        !keep(new oc.BRepCheck_Analyzer(result,true,false)).IsValid_2())
        throw Error('На торце не хватает материала для полного скругления');
      return result;
    }catch(error){result.delete();throw error;}
  }finally{for(const item of owned.reverse())item.delete();}
}
