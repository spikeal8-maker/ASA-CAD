import type {CadPartDocument} from '../../contracts/document';
import type {CadReferenceCaptureRequest} from '../../contracts/runtime';
import type {CadRenderFaceGroup,CadRenderMesh,CadViewportPick} from '../../contracts/render';
import {facePrismTarget} from '../../contracts/facePrism';
import {cross,dot,minus,unit,type V3} from '../../contracts/spatial';

export interface PrismPick {
  request:CadReferenceCaptureRequest;
  side:1;
  direction:V3;
  label:string;
}

// This lightweight test only controls the arrow. The runtime captures, validates
// and extrudes the actual surface. A mesh index never enters the history.
export function prismSelection(part:CadPartDocument,pick:CadViewportPick,mesh:CadRenderMesh,
  patch:CadRenderFaceGroup):PrismPick|null{
  const owner=facePrismTarget(part);
  if(!owner||owner.id!==pick.sourceFeatureId)return null;
  const direction=planarDirection(mesh,patch);
  if(!direction)return null;
  const axis=direction.findIndex(c=>Math.abs(c)>.999999);
  return {
    request:{sourceFeatureId:owner.id,point:pick.point,kind:'face',semanticRole:'offset-face'},
    side:1,direction,label:axis<0?'наклонная':(direction[axis]>0?'+':'−')+'XYZ'[axis],
  };
}

export function planarDirection(mesh:CadRenderMesh,patch:CadRenderFaceGroup){
  function get(i:number):V3{
    const k=mesh.indices[i]*3,p=mesh.positions;
    return [p[k],p[k+1],p[k+2]];
  }
  let largest=0,normal:V3|undefined;
  const end=patch.start+patch.count;
  for(let i=patch.start;i<end;i+=3){
    const a=get(i),n=cross(minus(get(i+1),a),minus(get(i+2),a));
    const area=dot(n,n);
    if(area>largest){largest=area;normal=n;}
  }
  if(!normal)return null;
  const direction=unit(normal);
  const anchor=get(patch.start);
  for(let i=patch.start;i<end;i++){
    const p=get(i);
    if(Math.abs(dot(direction,minus(p,anchor)))>1e-6*Math.max(10,Math.hypot(...p)))return null;
  }
  return direction;
}
