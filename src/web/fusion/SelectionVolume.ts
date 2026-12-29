import type {CadRenderMesh} from '../../contracts/render';
import {extents} from './SelectionGeometry';

type Three=typeof import('three');
type P = import('three').Vector3;
export type Volume={
  shape:'box'|'sphere'|'cylinder';center:readonly [number,number,number];
  x:number;y:number;z:number;radius:number;outside:boolean;crossing:boolean;
};

export function validVolume(v:Volume){
  const dimensions=v.shape==='box'?[v.x,v.y,v.z]:v.shape==='cylinder'?[v.radius,v.x]:[v.radius];
  return dimensions.every(x=>Number.isFinite(x)&&x>0)&&v.center.every(Number.isFinite);
}

function triangles(three:Three,m:CadRenderMesh,visit:(a:P,b:P,c:P)=>boolean){
  const a=new three.Vector3(),b=new three.Vector3(),c=new three.Vector3();
  const read=(point:P,i:number)=>point.fromArray(m.positions,3*m.indices[i]);
  for(let i=0;i<m.indices.length;i+=3)if(visit(read(a,i),read(b,i+1),read(c,i+2)))return true;
  return false;
}

/** Signed tetrahedra about a nearby reference keep the centroid stable for
 * translated solids and subtract inner shells automatically. */
export function centroid(three:Three,m:CadRenderMesh):[number,number,number]{
  const ref=new three.Vector3(...extents(m).center);
  const moment=new three.Vector3(),cross=new three.Vector3();
  let volume=0;
  triangles(three,m,(a,b,c)=>{
    a.sub(ref);b.sub(ref);c.sub(ref);
    const v=a.dot(cross.crossVectors(b,c));
    moment.addScaledVector(a.add(b).add(c),v);
    volume+=v;
    return false;
  });
  return Math.abs(volume)<1e-12?ref.toArray():moment.divideScalar(4*volume).add(ref).toArray();
}

function clip(polygon:P[],x:number,sign:number){
  const result:P[]=[];
  for(let i=0;i<polygon.length;i++){
    const a=polygon[i],b=polygon[(i+1)%polygon.length];
    const inside=(sign*(a.x-x)>=0);
    if(inside)result.push(a);
    if(inside!==(sign*(b.x-x)>=0))result.push(a.clone().lerp(b,(x-a.x)/(b.x-a.x)));
  }
  return result;
}

/** Compare with the displayed triangles, not a body's bounding-box corners.
 * Crossings include a region lying wholly inside a larger closed body. */
export function within(three:Three,m:CadRenderMesh,v:Volume){
  if(!validVolume(v))return false;
  const center=new three.Vector3(...v.center),zero=new three.Vector3(),nearest=new three.Vector3();
  const point=new three.Vector3(),tri=new three.Triangle();
  const half=new three.Vector3(v.x/2,v.y/2,v.z/2);
  const box=new three.Box3(half.clone().negate(),half);
  const squared=v.radius*v.radius;
  let inside=false,outside=false;
  for(let i=0;i<m.positions.length;i+=3){
    point.fromArray(m.positions,i).sub(center);
    if(v.shape==='box'?box.containsPoint(point):v.shape==='sphere'?point.lengthSq()<=squared:
      Math.abs(point.x)<=half.x&&point.y**2+point.z**2<=squared)inside=true;
    else outside=true;
    if(inside&&outside)return v.crossing;
  }
  if(inside)return !v.outside;
  if(!v.outside&&!v.crossing)return false;
  const ray=new three.Ray(zero,new three.Vector3(.613,.371,1).normalize());
  const crossings=new Set<number>();
  const touches=triangles(three,m,(a,b,c)=>{
    a.sub(center);b.sub(center);c.sub(center);
    if(ray.intersectTriangle(a,b,c,false,nearest))crossings.add(Math.round(nearest.length()*1e7));
    tri.set(a,b,c);
    if(v.shape==='box')return box.intersectsTriangle(tri);
    if(v.shape==='sphere')return tri.closestPointToPoint(zero,nearest).lengthSq()<=squared;
    // Clip the triangle against both end caps. The remaining convex
    // polygon intersects the round cylinder iff its projection hits the disk.
    const polygon=clip(clip([a,b,c],-half.x,1),half.x,-1);
    for(const p of polygon){p.x=0;if(p.lengthSq()<=squared)return true;}
    for(let i=1;i<polygon.length-1;i++){
      tri.set(polygon[0],polygon[i],polygon[i+1]);
      if(tri.closestPointToPoint(zero,nearest).lengthSq()<=squared)return true;
    }
    return false;
  });
  return touches||crossings.size%2!==0?v.crossing:v.outside;
}
