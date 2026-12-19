import type {Glyph} from '../contracts/formProfiles';
import type {Primitive,XY} from '../contracts/primitive';

/** Use the same UV loop on two concentric cylinders. Each horizontal unit
 * on the base surface is one millimetre of arc length. The seam is behind
 * the label. A ruled wall connects corresponding edges, including counters. */
export function cylindricalLetter(oc:any,p:Primitive,g:Glyph,keep:(v:any)=>any){
  const r=p.wrapRadius!;
  const axis=keep(new oc.gp_Ax3_3(keep(new oc.gp_Pnt_3(0,0,-r)),
    keep(new oc.gp_Dir_4(0,1,0)),keep(new oc.gp_Dir_4(0,0,-1))));
  function cap(radius:number){
    const surface=keep(new oc.Handle_Geom_Surface_2(new oc.Geom_CylindricalSurface_1(axis,radius)));
    const rings=[g.outline,...g.holes].map(path=>{
      const wire=keep(new oc.BRepBuilderAPI_MakeWire_1());
      const uv=([x,y]:XY)=>keep(new oc.gp_Pnt2d_3(Math.PI+x*p.width*(p.flip?-1:1)/r,y*p.length));
      const pts=(p.flip?[...path].reverse():path).map(uv);
      for(let i=0;i<pts.length;i++){
        const segment=keep(new oc.GCE2d_MakeSegment_1(pts[i],pts[(i+1)%pts.length]));
        const curve=keep(new oc.Handle_Geom2d_Curve_2(keep(segment.Value()).get()));
        const edge=keep(keep(new oc.BRepBuilderAPI_MakeEdge_30(curve,surface)).Edge());
        if(!oc.BRepLib.BuildCurves3d_2(edge))throw Error('Не удалось построить ребро буквы');
        wire.Add_1(edge);
      }
      if(!wire.IsDone())throw Error('Ошибка соединения букв на цилиндре');
      return keep(wire.Wire());
    });
    const builder=keep(new oc.BRepBuilderAPI_MakeFace_21(surface,rings[0],true));
    for(const hole of rings.slice(1))builder.Add(hole);
    if(!builder.IsDone())throw Error('Невозможно построить поверхность буквы');
    return {rings,face:keep(builder.Face())};
  }
  const inner=cap(p.cut?r-p.height:r),outer=cap(p.cut?r:r+p.height);
  const sew=keep(new oc.BRepBuilderAPI_Sewing(1e-6,true,true,true,false));
  sew.Add(keep(inner.face.Reversed()));
  sew.Add(outer.face);
  inner.rings.forEach((wire,i)=>sew.Add(keep(oc.BRepFill.Shell(wire,outer.rings[i]))));
  sew.Perform(keep(new oc.Message_ProgressRange_1()));
  const result=keep(sew.SewedShape());
  if(sew.NbFreeEdges()||result.ShapeType()!==oc.TopAbs_ShapeEnum.TopAbs_SHELL)
    throw Error('Не удалось замкнуть рельеф буквы');
  const maker=keep(new oc.BRepBuilderAPI_MakeSolid_3(keep(oc.TopoDS.Shell_1(result))));
  const solid=keep(maker.Solid());
  if(!oc.BRepLib.OrientClosedSolid(solid))throw Error('Проверьте глубину надписи');
  return solid;
}
