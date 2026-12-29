import type {CadSketch,CadSketchEntity,CadPoint2,CadDimension} from '../contracts/document';
import {toMeasureCurve,lineAngleDegrees,polar,distance,type SketchMeasureCurve} from './SketchMeasurementGeometry';

const tolerance=1e-7;
const tau=Math.PI*2;
const sub=(a:CadPoint2,b:CadPoint2):CadPoint2=>[a[0]-b[0],a[1]-b[1]];
const dot=(a:CadPoint2,b:CadPoint2)=>a[0]*b[0]+a[1]*b[1];
function unit([x,y]:CadPoint2):CadPoint2{
  const d=Math.hypot(x,y);
  return [x/d,y/d];
}
function overlapping(a:SketchMeasureCurve,b:SketchMeasureCurve){
  if(a.kind==='line'&&b.kind==='line'){
    const axis=unit(sub(a.b,a.a)),normal:CadPoint2=[-axis[1],axis[0]];
    const ends=[sub(b.a,a.a),sub(b.b,a.a)];
    if(ends.some(p=>Math.abs(dot(normal,p))>tolerance))return false;
    const t=ends.map(p=>dot(p,axis));
    return Math.min(distance(a.a,a.b),Math.max(...t))-Math.max(0,Math.min(...t))>tolerance;
  }
  if(a.kind==='line'||b.kind==='line'||distance(a.c,b.c)>tolerance||Math.abs(a.r-b.r)>tolerance)return false;
  if(a.kind==='circle'||b.kind==='circle')return true;
  return [-tau,0,tau].some(t=>(Math.min(a.end,b.end+t)-Math.max(a.start,b.start+t))*a.r>tolerance);
}

export function inspectOverlaps(sketch:CadSketch){
  const curves=sketch.entities.map(toMeasureCurve);
  const hits:number[][]=[];
  for(let i=0;i<curves.length;i++)for(let j=i+1;j<curves.length;j++){
    if(overlapping(curves[i],curves[j]))hits.push([i,j]);
    if(hits.length===100)return hits;
  }
  return hits;
}

function endpoints(c:SketchMeasureCurve){
  if(c.kind==='circle')return [];
  if(c.kind==='line')return [c.a,c.b].map((p,i)=>({point:p,tangent:unit(sub(i?c.a:c.b,p))}));
  return [c.start,c.end].map((t,i)=>({
    point:polar(c.c,c.r,t),
    tangent:[-Math.sin(t)*(i?-1:1),Math.cos(t)*(i?-1:1)] as CadPoint2,
  }));
}

/** G0/G1 at the closest pair of endpoints of two selected curves. */
export function sketchJoint(a:CadSketchEntity,b:CadSketchEntity){
  const first=endpoints(toMeasureCurve(a)),second=endpoints(toMeasureCurve(b));
  const links=first.flatMap(p=>second.map(q=>({
    distance:distance(p.point,q.point),
    angle:Math.acos(Math.max(-1,Math.min(1,-dot(p.tangent,q.tangent))))*180/Math.PI,
  })));
  return links.sort((a,b)=>a.distance-b.distance).slice(0,1);
}

export function dimensionActual(sketch:CadSketch,d:CadDimension){
  const [a,b]=d.entityIds.map(id=>sketch.entities.find(e=>e.id===id));
  if(!a)return;
  if(d.type==='diameter'&&a.type==='circle')return a.data.diameter;
  if(d.type==='radius'&&a.type!=='line')return a.type==='circle'?a.data.diameter/2:a.data.radius;
  if(a.type!=='line')return;
  const [x,y]=sub(a.data.to,a.data.from);
  if(d.type==='horizontal')return Math.abs(x);
  if(d.type==='vertical')return Math.abs(y);
  if(d.type==='linear'&&d.entityIds.length===1)return Math.hypot(x,y);
  if(d.type==='angular'&&b?.type==='line'){
    const degrees=lineAngleDegrees(a,b);
    if(degrees!==undefined)return d.value>90?180-degrees:degrees;
  }
}

function sample(c:SketchMeasureCurve,t:number):CadPoint2{
  if(c.kind==='line')return [c.a[0]+(c.b[0]-c.a[0])*t,c.a[1]+(c.b[1]-c.a[1])*t];
  const angle=c.kind==='circle'?t*tau:c.start+(c.end-c.start)*t;
  return polar(c.c,c.r,angle);
}

function pointGap(p:CadPoint2,c:SketchMeasureCurve){
  if(c.kind==='line'){
    const d=sub(c.b,c.a),t=dot(sub(p,c.a),d)/dot(d,d);
    return distance(p,sample(c,Math.min(1,Math.max(0,t))));
  }
  const [x,y]=sub(p,c.c);
  if(c.kind==='arc'&&(Math.atan2(y,x)-c.start+2*tau)%tau>c.end-c.start){
    return Math.min(distance(p,sample(c,0)),distance(p,sample(c,1)));
  }
  return Math.abs(Math.hypot(x,y)-c.r);
}

/** Discrete symmetric Hausdorff estimate. Always label this as sampled. */
export function sketchDeviation(a:CadSketchEntity,b:CadSketchEntity){
  const left=toMeasureCurve(a),right=toMeasureCurve(b);
  let largest=0;
  for(let i=0;i<=256;i++){
    largest=Math.max(largest,pointGap(sample(left,i/256),right),pointGap(sample(right,i/256),left));
  }
  return largest;
}
