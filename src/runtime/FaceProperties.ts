import {withWasmScope} from '../../vendor/toubkal/src/utils/WasmScope';
import * as stable from '../../vendor/toubkal/src/services/StableRef';

export function faceProperties(oc:any,face:any,props:any){
  oc.BRepGProp.SurfaceProperties_2(face,props,1e-10,false);
}

// The default BRepGProp rule underestimates highly curved B-splines.
// Keep the native moment centre and normalize the mass to the integrated
// arc length, including when StableRef scores an edge after reopening.
export function edgeProperties(oc:any,edge:any,props:any){
  withWasmScope(scope=>{
    const curve=scope.keep(new oc.BRepAdaptor_Curve_2(edge));
    const type=curve.GetType();
    if(type!==oc.GeomAbs_CurveType.GeomAbs_BSplineCurve&&type!==oc.GeomAbs_CurveType.GeomAbs_BezierCurve){
      oc.BRepGProp.LinearProperties(edge,props,false,false);
      return;
    }
    const base=scope.keep(new oc.GProp_GProps_1());
    oc.BRepGProp.LinearProperties(edge,base,false,false);
    const length=oc.GCPnts_AbscissaPoint.Length_3(curve,1e-10);
    if(base.Mass()>0&&length>0)props.Add(base,length/base.Mass());
  });
}

/** Fixed-order quadrature can miss internal knots in planar B-spline trims.
 * Use the same adaptive surface integral for capture, re-resolution and
 * measurement. Keep the vendor's scoring, deduplication and rejection rules.
 * The view is scoped to one call and never changes the shared WASM module. */
function faceKernel(oc:any){
  const properties=Object.create(oc.BRepGProp,{
    LinearProperties:{value:(edge:any,props:any)=>edgeProperties(oc,edge,props)},
    SurfaceProperties_1:{value:(face:any,props:any)=>faceProperties(oc,face,props)},
  });
  return Object.create(oc,{BRepGProp:{value:properties}});
}

export const captureFace:typeof stable.captureFace=(oc,shape,index)=>
  stable.captureFace(faceKernel(oc),shape,index);
export const captureFaceAtPoint:typeof stable.captureFaceAtPoint=(oc,shape,point)=>
  stable.captureFaceAtPoint(faceKernel(oc),shape,point);
export const resolveFace:typeof stable.resolveFace=(oc,shape,ref)=>
  stable.resolveFace(faceKernel(oc),shape,ref);
export const resolveEdge:typeof stable.resolveEdge=(oc,shape,ref)=>
  stable.resolveEdge(faceKernel(oc),shape,ref);
export const captureEdge:typeof stable.captureEdge=(oc,shape,index)=>
  stable.captureEdge(faceKernel(oc),shape,index);
export {type FaceSig,type EdgeSig} from '../../vendor/toubkal/src/services/StableRef';
