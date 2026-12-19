import type {PerspectiveCamera} from 'three';
import {dot,minus,plus,times,identity,type Basis,type V3} from '../../contracts/spatial';
import {atGrip,grips,type Sizing} from './Stretch';

export const axisIndex=(k:number)=>k>10?k-7:k;
export type Pixel=[number,number];
export type MapPoint=(point:V3)=>Pixel;
const delta=([a,b]:Pixel,[x,y]:Pixel):Pixel=>[a-x,b-y];
const det=([x,y]:Pixel,[a,b]:Pixel)=>x*b-y*a;
const length=(p:Pixel)=>Math.hypot(...p);
export function mapping(camera:PerspectiveCamera,w:number,h:number):MapPoint{
  return v=>{
    const q=camera.position.clone().set(...v).project(camera);
    return [(1+q.x)*w/2,(1-q.y)*h/2];
  };
}

/** Move the grabbed face along its local axis. Preserve the initial grab offset. */
export function travel(k:number,s:Sizing,camera:PerspectiveCamera,rect:DOMRect,start:Pixel,work:Basis=identity){
  const {width:w,height:h}=rect;
  const map=mapping(camera,w,h);
  const grip=atGrip(s,grips[k]),axes=s.axes;
  const basis=k===7?work:axes;
  const axis=k===4||k===11?0:k===5||k===12?1:2;
  const dir=basis[axis];
  const eye=camera.getWorldDirection(camera.position.clone()).toArray() as V3;
  const normal=k<4?axes[2]:minus(eye,times(dir,dot(eye,dir)));
  function onPlane([x,y]:Pixel){
    const point=(depth:number)=>camera.position.clone().set(2*(x-rect.left)/w-1,1-2*(y-rect.top)/h,depth)
      .unproject(camera).toArray() as V3;
    const a=point(-.5),ray=minus(point(.5),a);
    const t=dot(minus(grip,a),normal)/dot(ray,normal);
    return plus(a,times(ray,t));
  }
  const from=onPlane(start);
  const origin=map(grip);
  const vectors=basis.map(v=>delta(map(plus(grip,v)),origin));
  const visible=k<4?Math.abs(dot(eye,normal))>.2:Math.hypot(...normal)>.18;
  return (end:Pixel)=>{
    const offset=minus(onPlane(end),from);
    const [x,y]=delta(end,start);
    return basis.map((v,i)=>{
      const [a,b]=vectors[i];
      const d=dot(offset,v);
      if(visible&&Number.isFinite(d))return d;
      if(Math.hypot(a,b)<.2*Math.max(...vectors.map(length)))return i===2?-y/Math.max(...vectors.map(length)):0;
      return (x*a+y*b)/(a*a+b*b);
    }) as V3;
  };
}
export function targetSize(s:Sizing,k:number,d:V3,step:number,shift:boolean,alt:boolean){
  const out=[...s.size] as V3;
  const snap=(n:number)=>Math.max(step||.01,step?Math.round(n/step)*step:+n.toFixed(2));
  for(let i=0;i<3;i++){
    const sign=Math.sign(grips[k][i]);
    if(sign&&Math.abs(d[i])>1e-7)out[i]=snap(s.size[i]+d[i]*sign*(alt?2:1));
  }
  if(shift){
    const ratios=out.map((n,i)=>n/s.size[i]);
    const factor=ratios.reduce((a,b)=>Math.abs(b-1)>Math.abs(a-1)?b:a);
    return times(s.size,Math.max(factor,.01/Math.min(...s.size)));
  }
  return out;
}

/** Project a protractor in the rotation plane; keep the short diameter usable edge-on. */
export function dialAt(k:number,s:Sizing,map:MapPoint,w:number,h:number,axes:Basis=identity){
  const pivot=k===10?plus(s.center,times(axes[2],dot(minus(s.base,s.center),axes[2]))):s.center;
  const center=map(pivot);
  const project=(i:number)=>delta(map(plus(pivot,axes[i%3])),center);
  let u=project(k-7),v=project(k-6);
  const a=length(u),b=length(v);
  const scale=Math.max(a,b,Math.sqrt((a*a+b*b+Math.hypot(a*a-b*b,2*(u[0]*v[0]+u[1]*v[1])))/2));
  const cap=Math.max(48,Math.min(w,h)*.43);
  const corners=grips.slice(0,4).map(g=>length(delta(map(atGrip(s,g)),center)));
  const radius=Math.min(cap,Math.max(w<600?104:146,Math.max(...corners)*1.34));
  const ratio=det(u,v)/(scale*scale);
  if(Math.abs(ratio)<.25){
    const side=(ratio>0?1:-1)*.25;
    if(a>=b)v=[-u[1]*side,u[0]*side];else u=[v[1]*side,-v[0]*side];
  }
  const norm=(p:Pixel):Pixel=>[p[0]*radius/scale,p[1]*radius/scale];
  const x=norm(u),y=norm(v);
  const shaft=norm(project(k-8));
  function read(p:Pixel){
    const r=delta(p,center);
    const l=det(r,y)/det(x,y),m=det(x,r)/det(x,y);
    return {angle:Math.atan2(m,l)*180/Math.PI,distance:Math.hypot(l,m)};
  }
  const limits=grips.slice(0,4).flatMap(([i,j])=>[0,2].map(z=>map(atGrip(s,[i,j,z]))[1]));
  const reach=w<600||h<600?32:26;
  const above=Math.min(...limits)-reach-21;
  const below=Math.max(...limits)+reach+24;
  return {center,x,y,shaft,above,below,read};
}
export type Dial=ReturnType<typeof dialAt>;
