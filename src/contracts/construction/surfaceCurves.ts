import type {Construction} from './index';
import {cross,dot,length,sample,sub,unit,type V} from './geometry';
import {readSurface,smoothValues} from './parametric';
import type {Surface} from './sectionSpline';
import {surfaceMesh,type SurfaceMesh} from './surfaceMesh';

type Sheet=Pick<Construction,'tool'|'values'>;
export type SurfaceQuery=
  | {kind:'iso';axis:'u'|'v';parameter:number}
  | {kind:'intersect';origin:V;normal:V}
  | {kind:'project';points:V[];direction:V};
export const supportsSurface=(item:Sheet)=>smoothValues(item.tool,item.values);
const clamp=(x:number)=>Math.max(0,Math.min(x,1));
const uv=(m:SurfaceMesh,k:number)=>[k%m.columns/(m.columns-1),Math.floor(k/m.columns)/(m.rows-1)];
const eps=1e-7;

export function surfaceCurves(item:Sheet,request:SurfaceQuery):V[][]{
  const {surface,tolerance}=readSurface(item.tool,item.values);
  if(request.kind==='iso'){
    const {parameter:t,axis}=request;
    if(!(t>=0&&t<=1)||axis!=='u'&&axis!=='v')throw Error('Укажите постоянный U или V от 0 до 1');
    const n=axis==='u'?surface.nv:surface.nu;
    return [sample(Math.min(96,Math.max(32,n*4)),s=>axis==='u'?surface.at(t,s):surface.at(s,t))];
  }
  const mesh=surfaceMesh(surface,tolerance);
  if(request.kind==='project')return [project(surface,mesh,request.points,unit(request.direction))];
  return intersect(surface,mesh,request.origin,unit(request.normal));
}

// Test every candidate in the plane normal to the projection direction.
// The linearized UV is a starting point only. Correct the result on the
// continuous surface and reject ambiguous or missing hits.
function project(s:Surface,m:SurfaceMesh,points:V[],normal:V){
  if(!points.length||points.length>1024)throw Error('Для проецирования нужно от одной до 1024 точек');
  const a=unit(cross(normal,Math.abs(normal[0])<.9?[1,0,0]:[0,1,0])),b=cross(normal,a);
  const x=m.points.map(p=>dot(p,a)),y=m.points.map(p=>dot(p,b));
  const {indices}=m;
  return points.map(p=>{
    const px=dot(p,a),py=dot(p,b);
    let best:V|undefined,d=Infinity,tied=false;
    for(let k=0;k<indices.length;k+=3){
      const i=indices[k],j=indices[k+1],l=indices[k+2];
      const dx=x[j]-x[i],dy=y[j]-y[i],ex=x[l]-x[i],ey=y[l]-y[i],det=dx*ey-dy*ex;
      if(Math.abs(det)<1e-12)continue;
      const t=((px-x[i])*ey-(py-y[i])*ex)/det,h=(dx*(py-y[i])-dy*(px-x[i]))/det;
      if(t<-.05||h<-.05||t+h>1.05)continue;
      const [u0,v0]=uv(m,i),[u1,v1]=uv(m,j),[u2,v2]=uv(m,l);
      let u=clamp(u0+t*(u1-u0)+h*(u2-u0)),v=clamp(v0+t*(v1-v0)+h*(v2-v0));
      for(let step=0;step<12;step++){
        const point=s.at(u,v),r=sub(point,p),rx=dot(r,a),ry=dot(r,b);
        if(Math.hypot(rx,ry)<eps){
          const depth=length(r);
          if(depth<d-eps){best=point;d=depth;tied=false;}
          else if(best&&Math.abs(d-depth)<eps&&length(sub(best,point))>1e-5)tied=true;
          break;
        }
        const du=u>.5?-1e-6:1e-6,dv=v>.5?-1e-6:1e-6;
        const q=sub(s.at(u+du,v),point),w=sub(s.at(u,v+dv),point);
        const qx=dot(q,a)/du,qy=dot(q,b)/du,wx=dot(w,a)/dv,wy=dot(w,b)/dv;
        const area=qx*wy-qy*wx;
        if(Math.abs(area)<1e-12)break;
        u=clamp(u-(rx*wy-ry*wx)/area);v=clamp(v-(qx*ry-qy*rx)/area);
      }
    }
    if(tied)throw Error('Две поверхности равноудалены вдоль направления проекции');
    if(!best)throw Error('Точка вне поверхности или направление касается поверхности');
    return best;
  });
}

// For each sign-changing triangle edge refine the crossing in surface
// parameters. Stitch equal endpoints, including coincident closed seams.
function intersect(s:Surface,m:SurfaceMesh,origin:V,n:V){
  const level=(p:V)=>dot(sub(p,origin),n);
  const signs=m.points.map(level),roots=new Map<number,number>();
  const points:V[]=[],edges=new Map<number,Set<number>>(),lookup=new Map<string,number>();
  function add(p:V){
    const key=p.map(v=>Math.round(v/eps)).join(' ');
    const existing=lookup.get(key);
    if(existing!==undefined)return existing;
    const i=points.push(p)-1;
    lookup.set(key,i);edges.set(i,new Set());
    return i;
  }
  function root(i:number,j:number):number{
    if(i>j)return root(j,i);
    if(Math.abs(signs[i])<eps)return add(m.points[i]);
    if(Math.abs(signs[j])<eps)return add(m.points[j]);
    const key=i*m.points.length+j;
    if(roots.has(key))return roots.get(key)!;
    const [u,v]=uv(m,i),[x,y]=uv(m,j);
    let lo=0,hi=1,p=m.points[i];
    for(let k=0;k<48;k++){
      const t=(lo+hi)/2;
      p=s.at(u+(x-u)*t,v+(y-v)*t);
      const h=level(p);
      if(Math.abs(h)<1e-10)break;
      if(h*signs[i]>0)lo=t;else hi=t;
    }
    const idx=add(p);
    roots.set(key,idx);
    return idx;
  }
  for(let i=0;i<m.indices.length;i+=3){
    const tri=m.indices.slice(i,i+3);
    const cuts=new Set<number>();
    for(let j=0;j<3;j++){
      const a=tri[j],b=tri[(j+1)%3];
      if(Math.abs(signs[a])<eps)cuts.add(add(m.points[a]));
      else if(signs[a]*signs[b]<0)cuts.add(root(a,b));
    }
    if(cuts.size===3)throw Error('Участок поверхности совпадает с секущей плоскостью');
    if(cuts.size!==2)continue;
    const [a,b]=cuts;
    edges.get(a)!.add(b);edges.get(b)!.add(a);
  }
  const lines:V[][]=[];
  const walk=(start:number)=>{
    const line=[points[start]];
    let i=start;
    while(edges.get(i)!.size){
      const next=edges.get(i)!.values().next().value!;
      edges.get(i)!.delete(next);edges.get(next)!.delete(i);
      line.push(points[next]);i=next;
      if(i===start||edges.get(i)!.size>1)break;
    }
    if(line.length>1)lines.push(line);
  };
  for(const [i,adjacent] of edges)if(adjacent.size===1)walk(i);
  for(const [i,adjacent] of edges)while(adjacent.size)walk(i);
  if(!lines.length)throw Error('Секущая плоскость не пересекает поверхность');
  return lines;
}
