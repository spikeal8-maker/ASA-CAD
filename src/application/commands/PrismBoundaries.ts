import type { CadFeature, CadPoint2 as P, CadSketch } from '../../contracts/document';
import { originPlaneFrame } from '../../contracts/sketchWorkplane';
import { apply, times, type Basis, type V3 } from '../../contracts/spatial';
import { buildPrismProfiles, type CadProfileLoop, type CadProfileSegment } from '../SketchProfile';
import {integrateCurve} from '../ExactSketchCurve';

type Edge={kind:'edge';curve:'line'|'circle';mid:V3;axis:V3;length:number;radius?:number};
type Face={kind:'face';surf:'plane'|'cylinder';centroid:V3;axis:V3;area:number;radius?:number};
export type Signature=Edge|Face;
const delta=(a:P,b:P):P=>[a[0]-b[0],a[1]-b[1]];
const cross=(a:P,b:P)=>a[0]*b[1]-a[1]*b[0];
const along=(p:P,d:P,t:number):P=>[p[0]+t*d[0],p[1]+t*d[1]];

function arcSpan(s:Extract<CadProfileSegment,{kind:'arc'}>){
  const u=delta(s.from,s.center),v=delta(s.mid,s.center);
  return 2*Math.atan2(cross(u,v),u[0]*v[0]+u[1]*v[1]);
}

// Exact signed moments of chord triangles and circular segments. A sampled
// outline would move the cap centroid away from the actual OCC signature.
function moments(loop:CadProfileLoop){
  if(loop.circle)return {point:loop.circle.center,sign:1};
  const o=loop.segments[0].from;
  let x=0,y=0,area=0;
  for(const s of loop.exact??loop.segments){
    if(s.kind==='spline'){
      integrateCurve(s.net,(a,b,dx,dy,w)=>{
        const u=a-o[0],v=b-o[1],da=(u*dy-v*dx)*w;
        area+=da/2;x+=u*da/3;y+=v*da/3;
      });
      continue;
    }
    const a=delta(s.from,o),b=delta(s.to,o),w=cross(a,b)/2;
    area+=w;
    x+=w*(a[0]+b[0])/3;y+=w*(a[1]+b[1])/3;
    if(s.kind==='arc'){
      const t=arcSpan(s),r2=s.radius*s.radius;
      const mass=r2*(t-Math.sin(t))/2;
      const c=delta(s.center,o),d=delta(s.mid,s.center);
      const k=2*r2*Math.sin(t/2)**3/3;
      area+=mass;
      x+=c[0]*mass+k*d[0];y+=c[1]*mass+k*d[1];
    }
  }
  return {point:along(o,[x,y],1/area),sign:Math.sign(area)};
}

// Express each geometric signature in the original workplane. Keys are
// derived from sketch entity identity and loop membership, never mesh order.
export function prismBoundaries(sketch:CadSketch,p:CadFeature['parameters']){
  // A ruled or obliquely trimmed side has no orthogonal prism signature.
  if(p.endPlane||p.slopeU||p.slopeV)return new Map<string,Signature>();
  const profiles=buildPrismProfiles(sketch);
  const plane=originPlaneFrame(sketch.support as 'XY'|'XZ'|'YZ');
  const basis=[plane.u,plane.v,plane.normal] as Basis,n=basis[2];
  const back=Number(p.backDistance??0),d=Number(p.distance),h=d+back;
  const low=Number(p.start??(p.symmetric?-h/2:p.reverse?-d:-back));
  const at=(xy:P,z:number)=>apply(basis,[xy[0],xy[1],z]);
  const faces=new Map<string,Signature>();
  const ends=[[-1,low],[1,low+h]] as const;
  const midZ=low+h/2;
  for(const profile of profiles){
  let x=0,y=0;
  for(const loop of [profile.outer,...profile.holes]){
    const {point,sign}=moments(loop),outer=loop===profile.outer;
    const weight=loop.area*(outer?1:-1);
    x+=weight*point[0];y+=weight*point[1];
    const prefix=outer?'outer:':'inner:';
    const round=(id:string,radius:number,mid:P,length:number)=>{
      for(const [side,z] of ends)faces.set(prefix+id+':end'+side,
        {kind:'edge',curve:'circle',axis:n,mid:at(mid,z),radius,length});
      faces.set(prefix+id+':wall',
        {kind:'face',surf:'cylinder',axis:n,centroid:at(mid,midZ),radius,area:length*h});
    };
    if(loop.circle){
      const {entityId,radius,center}=loop.circle;
      round(entityId,radius,center,2*Math.PI*radius);
      continue;
    }
    const edges=loop.exact??loop.segments;
    let prev=edges.at(-1)!;
    for(const s of edges){
      const id=prefix+s.entityId;
      faces.set(id+':joint:'+prev.entityId,{kind:'edge',curve:'line',axis:n,mid:at(s.from,midZ),length:h});
      prev=s;
      // The spline wall is a swept surface, never a set of planar faces.
      if(s.kind==='spline')continue;
      if(s.kind==='arc'){
        const t=Math.abs(arcSpan(s));
        const mid=along(s.center,delta(s.mid,s.center),2*Math.sin(t/2)/t);
        round(s.entityId,s.radius,mid,s.radius*t);
        continue;
      }
      const d=delta(s.to,s.from),length=Math.hypot(...d),mid=along(s.from,d,.5);
      const axis=times(at(d,0),1/length);
      for(const [side,z] of ends)faces.set(id+':end'+side,{kind:'edge',curve:'line',axis,mid:at(mid,z),length});
      const normal=times(at([d[1],-d[0]],0),sign*(outer?1:-1)/length);
      faces.set(id+':wall',{kind:'face',surf:'plane',centroid:at(mid,midZ),axis:normal,area:h*length});
    }
  }
  const center:P=[x/profile.area,y/profile.area];
  const root=profile.outer.circle?.entityId??profile.outer.segments[0].entityId;
  for(const [side,z] of ends)faces.set('cap'+side+':'+root,
    {kind:'face',surf:'plane',centroid:at(center,z),axis:times(n,side),area:profile.area});
  }
  return faces;
}
