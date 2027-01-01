import type {ExactCurve} from '../application/ExactSketchCurve';
import type {CadPoint2} from '../contracts/sketch';

/** Own the temporary arrays and the handle. The handle adopts its spline;
 * deleting the raw pointer separately would invalidate retained edges. */
export function splineEdgeMaker(oc:any,keep:(x:any)=>any,net:ExactCurve,pnt:(p:CadPoint2)=>any){
  const {poles,knots,multiplicities,weights,degree}=net;
  const points=keep(new oc.TColgp_Array1OfPnt_2(1,poles.length));
  const values=keep(new oc.TColStd_Array1OfReal_2(1,knots.length));
  const mult=keep(new oc.TColStd_Array1OfInteger_2(1,knots.length));
  const w=weights&&keep(new oc.TColStd_Array1OfReal_2(1,weights.length));
  poles.forEach((p,i)=>{
    points.SetValue(i+1,pnt(p));
    if(weights)w.SetValue(i+1,weights[i]);
  });
  knots.forEach((t,i)=>{
    values.SetValue(i+1,t);
    mult.SetValue(i+1,multiplicities[i]);
  });
  const spline=weights?new oc.Geom_BSplineCurve_2(points,w,values,mult,degree,false,true):
    new oc.Geom_BSplineCurve_1(points,values,mult,degree,false);
  const curve=keep(new oc.Handle_Geom_Curve_2(spline));
  return keep(new oc.BRepBuilderAPI_MakeEdge_24(curve));
}
