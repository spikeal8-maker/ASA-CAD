import type {CadReferenceCaptureRequest,CadRuntimeReferenceCaptureResult} from '../contracts/runtime';
import {captureFaceAtPoint} from '../../vendor/toubkal/src/services/StableRef';
import {measureSolidEdge} from './OpenCascadeMeasure';
import {nearestVertex} from './OpenCascadeVertex';

/** Snapshot only the geometric signature. The caller owns the source shape. */
export function captureGeometry(oc:any,shape:any,request:CadReferenceCaptureRequest):CadRuntimeReferenceCaptureResult{
  const {kind,point,semanticRole,sourceFeatureId}=request;
  const signature=kind==='face'?captureFaceAtPoint(oc,shape,[...point]):
    kind==='edge'?measureSolidEdge({oc,shape},{point}).signature:
      nearestVertex(oc,shape,point);
  if(!signature)throw Error(`Could not capture ${kind} reference on feature ${sourceFeatureId}`);
  return {ownerFeatureId:sourceFeatureId,semanticRole,locator:{...signature}};
}
