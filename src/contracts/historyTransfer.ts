import type {CadFeature,CadPartDocument,CadSketch} from './document';
import {originPlaneFrame,sketchPlaneFrame,type CadPoint3} from './sketchWorkplane';

const blend=(f:CadFeature)=>f.type==='fillet'||f.type==='chamfer';
export function family(f:CadFeature){
  if(f.type==='extrude'||f.type==='revolve')return 'add';
  if(f.type==='cut-revolve'||f.type==='cut-extrude'&&
    (f.parameters.end==='through-all'||f.parameters.end==='blind'))return 'cut';
}

const vector=(v:unknown):v is CadPoint3=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
function frame(p:Readonly<CadPartDocument>,s:CadSketch){
  const plane=s.support;
  if(plane==='XY'||plane==='XZ'||plane==='YZ')return originPlaneFrame(plane as 'XY'|'XZ'|'YZ');
  const loc=p.stableReferences.find(ref=>ref.id===plane)?.locator;
  if(loc?.surf==='plane'&&vector(loc.centroid)&&vector(loc.axis)&&Math.hypot(...loc.axis)>1e-8)
    return sketchPlaneFrame(loc.axis,loc.centroid);
}

// A blend captured on the whole part after drilling may still belong to an
// earlier outside edge. Accept only full circular rims on the hole axes.
// The OCC replay additionally checks the actual edge against the uncut body.
function boreRim(p:Readonly<CadPartDocument>,cut:CadFeature,edge:CadFeature){
  if(cut.type!=='cut-extrude'||family(cut)!=='cut')return false;
  const s=p.sketches.find(sketch=>sketch.id===cut.parameters.sketchId);
  if(!s)return false;
  const plane=frame(p,s);
  if(!plane)return false;
  const {u,v,normal}=plane;
  const hole=cut.parameters.hole;
  const counter=hole&&typeof hole==='object'&&'diameter' in hole?Number(hole.diameter):undefined;
  const circles=s.entities.filter(e=>e.type==='circle'&&!e.data.construction);
  const refs=edge.inputReferences.map(id=>p.stableReferences.find(r=>r.id===id)).filter(r=>r?.ownerFeatureId===cut.id);
  return !!refs.length&&refs.every(ref=>{
    if(!ref)return false;
    const {curve,mid,length,radius,axis}=ref.locator;
    if(curve!=='circle'||!vector(mid)||!vector(axis)||typeof radius!=='number'||typeof length!=='number'||
      Math.abs(length-2*Math.PI*radius)>1e-7)return false;
    const dot=(a:CadPoint3,b:CadPoint3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
    if(Math.abs(Math.abs(dot(normal,axis))-1)>1e-8)return false;
    const x=dot(u,mid),y=dot(v,mid);
    return circles.some(e=>e.type==='circle'&&Math.hypot(e.data.center[0]-x,e.data.center[1]-y)<1e-7&&
      (Math.abs(e.data.diameter-2*radius)<1e-7||counter!==undefined&&Math.abs(counter-2*radius)<1e-7));
  });
}

export function transferBlocker(p:Readonly<CadPartDocument>,parents:Set<number>[],start:number,stop:number){
  for(let i=start;i<=stop;i++){
    const f=p.features[i];
    if(f.suppressed)return 'Сначала включите «'+f.name+'»';
    if(blend(f)){
      if(!parents[i].size||[...parents[i]].some(n=>!n||
          family(p.features[n])!=='add'&&!blend(p.features[n])&&!boreRim(p,p.features[n],f)))
        return 'От исходной геометрии зависит «'+f.name+'». Нельзя перенести обработку этого ребра';
    }else if(!family(f))return 'Перемещение «'+f.name+'» недоступно для этого типа операции';
  }
}
