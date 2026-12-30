import type { CadPartDocument, CadStableReference } from '../../contracts/document';
import { objectsOf, sameObjectData, type Block, type Item } from '../../contracts/objects';
import { dimensionsOf } from '../../contracts/primitive';
import { apply, dot, minus, orientation, plus, project, times, type V3 } from '../../contracts/spatial';
import { planeFramePoint, sketchPlaneFrame } from '../../contracts/sketchWorkplane';
import type { CadPoint2, CadSketch } from '../../contracts/sketch';
import { bore, boundary, failed, remap, usedReferences, type Stock } from './StockBoundary';

// A source step can contain many independent bodies. Resolve a boundary in
// the OLD local frame, follow only that object's id and let OCC verify the
// resulting geometric signature on rebuild. Never keep a display ordinal.
function frame(item:Block){
  const p=item.shape, axes=orientation(p), size=dimensionsOf(p);
  const center=plus([p.x,p.y,item.z],times(axes[2],size[2]/2));
  return {item,axes,size,center,shape:p};
}
type Frame=ReturnType<typeof frame>;
type Locator=CadStableReference['locator'];

function blocks(items:Item[],joined=false):Frame[]{
  return items.flatMap(item=>item.children ? blocks(item.children,joined||item.mode!=='group')
    : item.shape.cut&&!joined ? [] : [frame(item)]);
}

// Parametric sketches on the origin planes retain their world coordinates.
// Only rebind signatures on the changing support, never edit sketch points.
export function rebindProfileReferences(part:CadPartDocument,a:Stock,b:Stock){
  const used=usedReferences(part);
  part.stableReferences=part.stableReferences.map(ref=>{
    if(!used.has(ref.id))return ref;
    const rim=bore(part,ref);
    const match=boundary(a,ref.locator,rim);
    if(!match){
      // On a single known prism these must be exact source boundaries.
      // Do not let a stale signature drift to a nearby edge during replay.
      const {surf,curve}=ref.locator;
      if(ref.ownerFeatureId===part.features[0].id&&
        (surf==='plane'||curve===(a.shape.kind==='box'?'line':'circle')))throw Error(failed);
      return ref;
    }
    const locator=remap(ref.locator,a,b,match);
    if(boundary(b,locator,rim)?.mode!==match.mode)throw Error(failed);
    return {...ref,locator};
  });
}

// Sketch coordinates use the world origin projected onto the support. A
// tangential body move must therefore also move the profile in that frame.
function moveSketch(part:CadPartDocument,sketch:CadSketch,a:Frame,b:Frame,old:Locator,next:Locator,swap:Set<string>){
  const from=sketchPlaneFrame(old.axis as V3,old.centroid as V3);
  const to=sketchPlaneFrame(next.axis as V3,next.centroid as V3);
  const rotate=(v:V3)=>apply(b.axes,project(a.axes,v));
  const uv=(v:V3):CadPoint2=>[dot(v,to.u as V3),dot(v,to.v as V3)];
  const [cos,sin]=uv(rotate(from.u as V3));
  if(Math.abs(sin)>1e-7){
    // At a quarter turn the same sketch entity changes its driving axis.
    // An oblique turn cannot represent an axial constraint losslessly.
    const ids=new Set(sketch.entities.map(e=>e.id));
    for(const d of [...part.dimensions,...part.constraints]){
      if((d.type!=='horizontal'&&d.type!=='vertical')||!ids.has(d.entityIds[0]))continue;
      if(Math.abs(cos)>1e-7)throw Error('Поворот изменит горизонтальные или вертикальные связи эскиза на грани.');
      swap.add(d.id);
    }
  }
  const point=(xy:CadPoint2)=>{
    const world=planeFramePoint(from,xy) as V3;
    return uv(minus(plus(b.center,rotate(minus(world,a.center))),to.origin as V3));
  };
  for(const entity of sketch.entities){
    if(entity.type==='line'){
      entity.data.from=point(entity.data.from);
      entity.data.to=point(entity.data.to);
    }else{
      entity.data.center=point(entity.data.center);
      if(entity.type==='arc'){
        const tau=2*Math.PI, sweep=entity.data.endAngle-entity.data.startAngle;
        const angle=(entity.data.startAngle+Math.atan2(sin,cos))%tau;
        entity.data.startAngle=angle<0?angle+tau:angle;
        entity.data.endAngle=entity.data.startAngle+sweep;
      }
    }
  }
}

export function rebindObjectReferences(part:CadPartDocument,next:Item[],mode:'object'|'face'):void{
  const previous=objectsOf(part);
  if(!previous||!part.stableReferences.length)return;
  const before=blocks(previous),after=blocks(next);
  const byId=new Map(after.map(b=>[b.item.id,b]));
  const changed=new Set(before.filter(a=>{
    const b=byId.get(a.item.id);
    return !b||a.item.z!==b.item.z||!sameObjectData(a.shape,b.shape);
  }));
  if(before.length===after.length&&!changed.size)return;
  // Press/pull of just one face does not translate profiles on adjacent faces.
  const sketches=new Map<CadSketch,CadSketch>(),swap=new Set<string>();
  const used=usedReferences(part);
  const start=part.features.findIndex(f=>f.type==='objects');
  const upstream=new Set(part.features.slice(0,start).map(f=>f.id));
  const references=part.stableReferences.map(ref=>{
    if(!used.has(ref.id)||ref.ownerFeatureId&&upstream.has(ref.ownerFeatureId))return ref;
    const rim=bore(part,ref);
    const hits=before.flatMap(a=>{
      const match=boundary(a,ref.locator,rim);
      return match?[{a,match}]:[];
    });
    if(!hits.length){
      // Geometry created by a later operation has its own persistent
      // signature. It is not necessarily a boundary of the base solid.
      if((ref.ownerFeatureId===part.features[0].id&&changed.size)||
          after.some(f=>boundary(f,ref.locator,rim)))throw Error(failed);
      return ref;
    }
    if(hits.length!==1)throw Error(failed);
    const {a,match}=hits[0],b=byId.get(a.item.id);
    if(!b||a.item.shape.kind!==b.item.shape.kind||a.item.shape.cut!==b.item.shape.cut)throw Error(failed);
    // A cut on an origin plane stays put even when the stock and a later
    // sketch on its remaining face move together.
    let follow=mode==='object';
    if(follow&&match.mode==='plane'){
      const owner=part.features.find(f=>f.id===ref.ownerFeatureId);
      if(owner?.type==='cut-extrude'){
        const cut=part.sketches.find(s=>s.id===owner.parameters.sketchId);
        if(cut&&['XY','XZ','YZ'].includes(cut.support))follow=false;
      }
    }
    const locator=changed.has(a)?remap(ref.locator,a,b,match,follow):ref.locator;
    if(boundary(b,locator,rim)?.mode!==match.mode||after.some(f=>f!==b&&boundary(f,locator,rim)))throw Error(failed);
    if(locator===ref.locator)return ref;
    if(mode==='object'&&match.mode==='plane'){
      for(const source of part.sketches){
        if(source.support!==ref.id)continue;
        const sketch=structuredClone(source);
        moveSketch(part,sketch,a,b,ref.locator,locator,swap);
        sketches.set(source,sketch);
      }
    }
    return {...ref,locator};
  });
  part.stableReferences=references;
  if(sketches.size)part.sketches=part.sketches.map(s=>sketches.get(s)??s);
  if(swap.size)for(const d of [...part.dimensions,...part.constraints]){
    if(swap.has(d.id)&&(d.type==='horizontal'||d.type==='vertical'))d.type=d.type==='horizontal'?'vertical':'horizontal';
  }
}
