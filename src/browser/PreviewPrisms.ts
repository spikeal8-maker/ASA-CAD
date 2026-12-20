import type * as Three from 'three';
import {insideLoop,loopsIntersect} from '../application/ProfileCurves';
import {analyzeSketchProfile,type CadProfileLoop} from '../application/SketchProfile';
import type {CadPartDocument,CadSketch} from '../contracts/document';

type Region={loop:CadProfileLoop;ring:Three.Vector2[];height:number;base:number;children:Region[]};

// Common planar parts (mounting plates, flanges). Only use a section stack if
// every new footprint is strictly contained in an existing positive region.
// Otherwise the exact Boolean runtime is the authority, even for a tangent cut.
export function stackedPrisms(T:typeof Three,part:CadPartDocument,solve:(s:CadSketch)=>CadSketch|undefined){
  if(part.bodies.length!==1||part.features.length<2||part.features.length>64)return;
  const regions:Region[]=[];
  let remaining=4096;
  for(const f of part.features){
    const p=f.parameters;
    const cut=f.type==='cut-extrude';
    if(f.suppressed||f.inputReferences.length||(!cut&&f.type!=='extrude'))return;
    if(Object.keys(p).some(k=>k!=='sketchId'&&k!==(cut?'end':'distance')))return;
    if(cut&&(p.end!=='through-all'||!regions.length))return;
    const height=cut?0:p.distance;
    if(typeof height!=='number'||!Number.isFinite(height)||(!cut&&height<=0))return;
    const raw=part.sketches.find(s=>s.id===p.sketchId);
    if(!raw||raw.support!=='XY'||raw.entities.length>128)return;
    const sketch=solve(raw);
    if(!sketch)return;
    const result=analyzeSketchProfile(sketch);
    if(!result.ok||result.profile.holes.length)return;
    const loop=result.profile.outer;
    if(loop.segments.some(s=>s.kind!=='line'))return;
    let parent:Region|undefined;
    for(const prior of regions){
      if(loopsIntersect(prior.loop,loop)||insideLoop(prior.loop.outline[0],loop))return;
      if(insideLoop(loop.outline[0],prior.loop))parent=prior;
    }
    if(regions.length&&(!parent||!parent.height||(!cut&&height<=parent.height)))return;
    const c=loop.circle;
    const ring=c?Array.from({length:128},(_,i)=>{
      const t=i*Math.PI/64;
      return new T.Vector2(c.center[0]+c.radius*Math.cos(t),c.center[1]+c.radius*Math.sin(t));
    }):loop.outline.map(([x,y])=>new T.Vector2(x,y));
    remaining-=ring.length;
    if(remaining<0)return;
    if(T.ShapeUtils.isClockWise(ring))ring.reverse();
    // The inscribed display polygon must also contain all child vertices.
    if(parent?.loop.circle){
      const {center,radius}=parent.loop.circle;
      if(ring.some(p=>Math.hypot(p.x-center[0],p.y-center[1])>=radius*Math.cos(Math.PI/128)))return;
    }
    const region:Region={loop,ring,height,base:parent?.height??0,children:[]};
    parent?.children.push(region);
    regions.push(region);
  }
  const vertices:number[]=[];
  function cap(outer:Region,holes:Region[],bottom=false){
    const z=bottom?0:outer.height;
    const contours=holes.map(h=>h.ring);
    const faces=T.ShapeUtils.triangulateShape(outer.ring,contours);
    const points=[...outer.ring,...contours.flat()];
    const expected=T.ShapeUtils.area(outer.ring)-contours.reduce((sum,r)=>sum+T.ShapeUtils.area(r),0);
    let area=0;
    for(const [i,j,k] of faces){
      const a=points[i],b=points[j],c=points[k];
      const cross=(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
      if(!Number.isFinite(cross)||cross<=0)return false;
      area+=cross/2;
      const [u,v]=bottom?[c,b]:[b,c];
      vertices.push(a.x,a.y,z,u.x,u.y,z,v.x,v.y,z);
    }
    return expected>0&&Math.abs(expected-area)<expected*1e-7;
  }
  if(!cap(regions[0],regions.filter(r=>!r.height),true))return;
  for(const region of regions){
    const {ring,height:h,base:b}=region;
    if(h&&!cap(region,region.children))return;
    // CCW walls point outwards for bosses, inwards for through holes (h < b).
    for(let i=0;i<ring.length;i++){
      const a=ring[i],v=ring[(i+1)%ring.length];
      vertices.push(a.x,a.y,b,v.x,v.y,b,v.x,v.y,h,a.x,a.y,b,v.x,v.y,h,a.x,a.y,h);
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geometry.computeVertexNormals();
  return geometry;
}
