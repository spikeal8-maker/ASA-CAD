import type { CadPartDocument, CadStableReference } from '../../contracts/document';
import type { CadSketch } from '../../contracts/sketch';
import type { Primitive } from '../../contracts/primitive';
import { apply, axisOK, dot, minus, plus, project, times, vectorOK, type Basis, type V3 } from '../../contracts/spatial';
import { originPlaneFrame, planeFramePoint, sketchPlaneFrame } from '../../contracts/sketchWorkplane';

const close = (a:number,b:number) => Math.abs(a-b)<1e-6;
const axial = (v:V3,k:number) => close(Math.abs(v[k]),1)&&Math.hypot(v[(k+1)%3],v[(k+2)%3])<1e-7;
export const failed = 'Изменение нарушит привязку к грани или ребру. Сохраните исходное тело и проверьте его размеры.';

export type Stock={axes:Basis;center:V3;size:V3;shape:Pick<Primitive,'kind'|'wall'|'cut'|'deform'>};
type Locator=CadStableReference['locator'];

// A captured pick is not a dependency yet. It retains its original locator
// until a sketch or an operation actually consumes it.
export function usedReferences(part:CadPartDocument){
  return new Set<string>([
    ...part.sketches.map(s=>s.support),
    ...part.features.flatMap(f=>f.inputReferences),
  ]);
}

export function circleProfile(part:CadPartDocument,sketch:CadSketch){
  const circle=sketch.entities[0];
  if(sketch.entities.length!==1||circle.type!=='circle'||sketch.constraintIds.length)return;
  const dimensions=part.dimensions.filter(d=>d.driving&&sketch.dimensionIds.includes(d.id));
  const d=dimensions[0];
  if(dimensions.length>1||d&&(d.entityIds[0]!==circle.id||!['diameter','radius'].includes(d.type)))return;
  const width=d?d.value*(d.type==='radius'?2:1):circle.data.diameter;
  return {center:circle.data.center,width,dimension:d};
}

// A circular rim may belong to a cut rather than a cylinder. Verify both
// its radius and its axis in the old sketch frame before following that cut.
export function bore(part:CadPartDocument,ref:CadStableReference){
  const loc=ref.locator;
  if(loc.kind!=='edge'||loc.curve!=='circle'||!vectorOK(loc.mid as V3)||!axisOK(loc.axis as V3))return;
  const owner=part.features.find(f=>f.id===ref.ownerFeatureId);
  if(owner?.type!=='cut-extrude'||owner.parameters.hole)return;
  const sketch=part.sketches.find(s=>s.id===owner.parameters.sketchId);
  if(!sketch)return;
  const circle=circleProfile(part,sketch);
  if(!circle||!close(2*Number(loc.radius),circle.width))return;
  const s=sketch.support;
  const support=part.stableReferences.find(r=>r.id===s)?.locator;
  const frame=s==='XY'||s==='XZ'||s==='YZ'?originPlaneFrame(s as 'XY'|'XZ'|'YZ'):
    support?.surf==='plane'?sketchPlaneFrame(support.axis as V3,support.centroid as V3):undefined;
  if(!frame||!axial(project([frame.u,frame.v,frame.normal] as Basis,loc.axis as V3),2))return;
  const delta=minus(loc.mid as V3,planeFramePoint(frame,circle.center) as V3);
  if(!close(dot(delta,frame.u as V3),0)||!close(dot(delta,frame.v as V3),0))return;
  return {...circle,attached:!!support,frame};
}

export function boundary(a:Stock,loc:Locator,rim?:ReturnType<typeof bore>){
  const p=a.shape;
  const center=(loc.kind==='face'?loc.centroid:loc.mid) as V3, axis=loc.axis as V3;
  if(p.deform||!vectorOK(center)||!axisOK(axis))return;
  const local=project(a.axes,minus(center,a.center));
  if(local.some((v,i)=>Math.abs(v)>a.size[i]/2+1e-6))return;
  // A dot product close to ±1 alone can conceal a significant lateral
  // displacement at the end of a long edge.
  const dir=project(a.axes,axis), k=dir.findIndex((_,i)=>axial(dir,i));
  if(k<0)return;
  const side=(i:number)=>close(Math.abs(local[i]),a.size[i]/2);
  const round=p.kind==='cylinder'||p.kind==='tube';
  if(round&&(!close(a.size[0],a.size[1])||k!==2))return;
  if(loc.kind==='face'&&loc.surf==='plane'){
    if(!side(k)||Math.sign(dir[k]*local[k])!==(p.cut?-1:1)||!(Number(loc.area)>0))return;
    if(round&&Math.hypot(local[0],local[1])>a.size[0]/2+1e-6)return;
    return {local,dir,k,mode:'plane' as const};
  }
  if(loc.kind==='edge'&&loc.curve==='line'&&p.kind==='box'){
    const length=Number(loc.length);
    if(!side((k+1)%3)||!side((k+2)%3)||!(length>0)||2*Math.abs(local[k])+length>a.size[k]+1e-6)return;
    return {local,dir,k,mode:'line' as const};
  }
  if(rim&&!p.cut&&side(k)){
    const r=rim.width/2;
    const fits=p.kind==='box'?local.every((v,i)=>i===k||Math.abs(v)+r<a.size[i]/2)
      :p.kind==='cylinder'&&Math.hypot(local[0],local[1])+r<a.size[0]/2;
    if(fits)return {local,dir,k,mode:'bore' as const,attached:rim.attached};
  }
  if(round&&loc.kind==='edge'&&loc.curve==='circle'&&side(2)&&Math.hypot(local[0],local[1])<1e-6){
    const r=Number(loc.radius);
    if(close(r,a.size[0]/2))return {local,dir,k,mode:'outer' as const};
    if(p.kind==='tube'&&close(r,a.size[0]/2-p.wall))return {local,dir,k,mode:'inner' as const};
  }
}

type Plane={area:number;centroid:V3};

// Keep the signed area and first moment of the trim, not its fraction of
// the stock. Work relative to the old face centre to avoid cancellation.
// In-plane offsets are rigid for attached cuts and world-fixed otherwise.
export function retainedPlane(loc:Locator,old:Plane,next:Plane,axis:V3,rotate?:(v:V3)=>V3){
  const kept=Number(loc.area),removed=old.area-kept,area=next.area-removed;
  if(!(area>0))throw Error(failed);
  const relative=minus(loc.centroid as V3,old.centroid);
  const shift=minus(next.centroid,old.centroid);
  const moment=rotate?times(rotate(relative),kept):plus(times(relative,kept),times(shift,removed));
  const tangent=minus(moment,times(axis,dot(moment,axis)));
  return {area,centroid:plus(next.centroid,times(tangent,1/area))};
}

export function remap(loc:Locator,a:Stock,b:Stock,match:NonNullable<ReturnType<typeof boundary>>,follow=false):Locator{
  const {local,dir,k,mode}=match;
  const rotate=(v:V3)=>apply(b.axes,v);
  const move=(v:V3)=>plus(b.center,rotate(v));
  const axis=rotate(dir);
  const scale=(i:number)=>b.size[i]/a.size[i];
  if(mode==='plane'){
    const full=(f:Stock)=>{
      const {kind,wall}=f.shape;
      const d=f.size[0];
      const area=kind==='box'?f.size[(k+1)%3]*f.size[(k+2)%3]:
        kind==='tube'?Math.PI*wall*(d-wall):Math.PI*d*d/4;
      return {area,centroid:plus(f.center,times(f.axes[k],Math.sign(local[k])*f.size[k]/2))};
    };
    if(['box','cylinder','tube'].includes(a.shape.kind)){
      const old=full(a);
      if(Number(loc.area)<old.area-1e-6){
        const rigid=follow?(v:V3)=>rotate(project(a.axes,v)):undefined;
        return {...loc,axis,...retainedPlane(loc,old,full(b),axis,rigid)};
      }
    }
    const cap=(f:Stock)=>f.size[0]-f.shape.wall;
    const ratio=a.shape.kind==='tube' ? cap(b)*b.shape.wall/(cap(a)*a.shape.wall)
      : scale((k+1)%3)*scale((k+2)%3);
    const centroid=move(local.map((v,i)=>v*scale(i)) as V3);
    return {...loc,axis,centroid,area:Number(loc.area)*ratio};
  }
  if(mode==='line'){
    const mid=move(local.map((v,i)=>i===k?v:v*scale(i)) as V3);
    const length=Number(loc.length)+b.size[k]-a.size[k];
    if(length<=0)throw Error(failed);
    return {...loc,axis,mid,length};
  }
  if(match.mode==='bore'){
    const attached=follow&&match.attached;
    if(!attached&&!close(dot(axis,loc.axis as V3),1))throw Error(failed);
    const v=attached?[...local] as V3:project(b.axes,minus(loc.mid as V3,b.center));
    v[k]=local[k]*scale(k);
    return {...loc,axis,mid:move(v)};
  }
  const radius=b.size[0]/2-(mode==='inner'?b.shape.wall:0);
  const mid=move([0,0,local[2]*scale(2)]);
  return {...loc,axis,mid,radius,length:Number(loc.length)*radius/Number(loc.radius)};
}
