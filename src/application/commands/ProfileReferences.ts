import type { CadDimension, CadFeature, CadPartDocument } from '../../contracts/document';
import { originPlaneFrame } from '../../contracts/sketchWorkplane';
import { apply, type Basis, type V3 } from '../../contracts/spatial';
import type { CadSketch, CadSketchLineEntity } from '../../contracts/sketch';
import { rebindProfileReferences } from './ObjectReferences';
import { bore, circleProfile, usedReferences } from './StockBoundary';
import {syncArcDimension} from './StretchRoundProfile';

export function rectangle(part:CadPartDocument,sketch:CadSketch) {
  const lines=sketch.entities.filter((e):e is CadSketchLineEntity=>e.type==='line'&&!e.data.construction);
  if(lines.length!==4 || lines.length!==sketch.entities.length||
     lines.some((e,i)=>e.data.role!=='rectangle-edge-'+i))return;
  const constraints=part.constraints.filter(c=>sketch.constraintIds.includes(c.id));
  if(constraints.some(c=>!['horizontal','vertical','coincident'].includes(c.type)))return;
  const dims=part.dimensions.filter(d=>sketch.dimensionIds.includes(d.id));
  if(dims.some(d=>d.type!=='linear'||d.entityIds.length!==1))return;
  const spans=([0,1] as const).map(axis=>{
    const coords=lines.map(e=>e.data.from[axis]);
    const dimensions=dims.filter(d=>d.entityIds[0]===lines[axis].id||d.entityIds[0]===lines[axis+2].id);
    const size=dimensions.find(d=>d.driving)?.value??(Math.max(...coords)-Math.min(...coords));
    const low=(Math.min(...coords)+Math.max(...coords)-size)/2;
    return {low,size,axis,dimensions};
  });
  return {spans,lines};
}

// Derive the stock only for a known sketch template. Arbitrary constrained
// profiles, multiple loops and face-based additions still require OCC resolution.
export function stockProfile(part:CadPartDocument,p:CadFeature['parameters']){
  if(p.endPlane||p.slopeU||p.slopeV)return;
  const sketch=part.sketches.find(s=>s.id===p.sketchId);
  if(!sketch||!(sketch.support==='XY'||sketch.support==='XZ'||sketch.support==='YZ'))return;
  const plane=originPlaneFrame(sketch.support as 'XY'|'XZ'|'YZ');
  const axes=[plane.u,plane.v,plane.normal] as Basis;
  const back=Number(p.backDistance??0),forward=Number(p.distance),h=forward+back;
  const z=Number(p.start??(p.symmetric?-h/2:p.reverse?-forward:-back))+h/2;
  const stock=(kind:'box'|'cylinder',x:number,y:number,size:V3)=>({
    axes,size,center:apply(axes,[x,y,z]),shape:{kind,cut:false,wall:0},
  });
  const rect=rectangle(part,sketch);
  if(rect){
    const [u,v]=rect.spans;
    return stock('box',u.low+u.size/2,v.low+v.size/2,[u.size,v.size,h]);
  }
  const circle=circleProfile(part,sketch);
  if(circle)return stock('cylinder',...circle.center,[circle.width,circle.width,h]);
}

export function rebindExtrusion(part:CadPartDocument,feature:CadFeature,next:CadFeature['parameters']){
  if(!part.stableReferences.length||feature!==part.features[0]||feature.type!=='extrude')return;
  const a=stockProfile(part,feature.parameters),b=stockProfile(part,next);
  if(a&&b)rebindProfileReferences(part,a,b);
}

export function rebindProfileDimension(part:CadPartDocument,dimension:CadDimension,value:number){
  if(syncArcDimension(part,dimension,value))return;
  const first=part.features[0];
  if(!part.stableReferences.length||dimension.value===value)return;
  // Validate every affected signature before publishing any of them, even
  // if the caller still retains the previous document after a rejected edit.
  const pending={...part};
  if(dimension.type==='diameter'||dimension.type==='radius'){
    const radius=dimension.type==='diameter'?value/2:value;
    const used=usedReferences(part);
    pending.stableReferences=part.stableReferences.map(ref=>{
      if(!used.has(ref.id))return ref;
      if(bore(part,ref)?.dimension!==dimension)return ref;
      return {...ref,locator:{...ref.locator,radius,length:2*Math.PI*radius}};
    });
  }
  if(first?.type==='extrude'&&part.sketches.find(s=>s.id===first.parameters.sketchId)?.dimensionIds.includes(dimension.id)){
    const p=first.parameters;
    const dimensions=part.dimensions.map(d=>d===dimension?{...d,value}:d);
    const a=stockProfile(part,p),b=stockProfile({...part,dimensions},p);
    if(a&&b)rebindProfileReferences(pending,a,b);
  }
  part.stableReferences=pending.stableReferences;
}
