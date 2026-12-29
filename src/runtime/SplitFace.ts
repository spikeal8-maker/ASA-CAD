import type {CadFeature} from '../contracts/document';
import {shapeBounds,shapeVolume} from './ShapeAnalysis';

/** A projected cutting plane only contributes trimmed intersection edges on
 * the designated face. The result remains one solid, with distinct faces. */
export function splitFace(oc:any,body:any,face:any,feature:CadFeature,keep:(v:any)=>any){
  const failed='Не удалось разделить грань. Проверьте направление и смещение.';
  try{
    const kinds=oc.TopAbs_ShapeEnum;
    const walk=(shape:any,type:any)=>keep(new oc.TopExp_Explorer_2(shape,type,kinds.TopAbs_SHAPE));
    const count=(shape:any,type:any)=>{
      let n=0;
      for(const faces=walk(shape,type);faces.More();faces.Next())n++;
      return n;
    };
    const initial=body;
    const {axis,operation,offset}=feature.parameters;
    const direction=keep(new oc.gp_Dir_4(+(axis===0),+(axis===1),+(axis===2)));
    const bounds=shapeBounds(oc,face);
    const mid=[(bounds.maxX+bounds.minX)/2,(bounds.maxY+bounds.minY)/2,(bounds.maxZ+bounds.minZ)/2];
    mid[Number(axis)]+=Number(offset);
    let point=keep(new oc.gp_Pnt_3(...mid)),normal=direction;
    if(operation==='silhouette'){
      const surface=keep(new oc.BRepAdaptor_Surface_2(face,true));
      if(surface.GetType()===oc.GeomAbs_SurfaceType.GeomAbs_Cylinder){
        const cylinder=keep(surface.Cylinder());
        point=keep(cylinder.Location());
        const n=keep(keep(cylinder.Axis()).Direction());
        if(Math.abs(n.Dot(direction))>1-1e-8)throw Error('Направление наблюдения совпадает с осью цилиндра');
        normal=keep(keep(n.Crossed(direction)).Crossed(n));
      }else if(surface.GetType()===oc.GeomAbs_SurfaceType.GeomAbs_Sphere){
        const sphere=keep(surface.Sphere());
        point=keep(sphere.Location());
        // A great circle through the original UV poles cannot be split by
        // SplitShape. Reparameterize a complete, single-face sphere with
        // the requested viewing axis. Never replace a trimmed/mixed solid.
        if(count(body,kinds.TopAbs_FACE)===1&&count(body,kinds.TopAbs_SOLID)===1){
          const axes=keep(new oc.gp_Ax2_3(point,direction));
          body=keep(keep(new oc.BRepPrimAPI_MakeSphere_9(axes,sphere.Radius())).Shape());
          face=keep(oc.TopoDS.Face_1(keep(walk(body,kinds.TopAbs_FACE).Current())));
        }
      }else throw Error('Для разделения по силуэту выберите цилиндрическую или сферическую грань.');
    }
    const plane=keep(new oc.gp_Pln_3(point,normal));
    const section=keep(new oc.BRepAlgoAPI_Section_5(face,plane,false));
    section.ComputePCurveOn1(true);
    section.Approximation(true);
    section.Build(keep(new oc.Message_ProgressRange_1()));
    if(!section.IsDone())throw Error(failed);
    const split=keep(new oc.BRepFeat_SplitShape_2(body));
    const it=walk(keep(section.Shape()),kinds.TopAbs_EDGE);
    if(!it.More())throw Error('Плоскость не пересекает выбранную грань.');
    for(;it.More();it.Next())split.Add_3(keep(oc.TopoDS.Edge_1(keep(it.Current()))),face);
    split.Build(keep(new oc.Message_ProgressRange_1()));
    if(!split.IsDone())throw Error(failed);
    const result=split.Shape();
    try{
      if(result.IsNull()||!keep(new oc.BRepCheck_Analyzer(result,true,false)).IsValid_2()||
        count(result,kinds.TopAbs_FACE)<=count(body,kinds.TopAbs_FACE)||
        count(result,kinds.TopAbs_SOLID)!==count(body,kinds.TopAbs_SOLID))throw Error(failed);
      const volume=shapeVolume(oc,initial,true),next=shapeVolume(oc,result,true);
      if(!(next>0)||Math.abs(next-volume)>1e-6*Math.max(1,volume))throw Error(failed);
      return result;
    }catch(e){result.delete();throw e;}
  }catch(e){
    if(e instanceof Error&&/[А-Яа-я]/.test(e.message))throw e;
    throw Error(failed);
  }
}
