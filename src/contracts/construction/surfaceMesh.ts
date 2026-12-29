import {cross,length,mix,sample,sub,type Geometry,type V} from './geometry';
import type {Surface} from './sectionSpline';

export type SurfaceMesh={
  columns:number;rows:number;
  points:V[];indices:number[];
  seams?:V[][];
  loopU:boolean;loopV:boolean;
  area:number;maxSag:number;maxResidual:number;tolerance:number;
};
const distance=(p:V,q:V)=>length(sub(p,q));
const maxGrid=128;
function safe(point:V){
  if(!point.every(x=>Number.isFinite(x)&&Math.abs(x)<=1e7))throw Error('Проверьте координаты поверхности');
  return point;
}

/** Separate evaluator and display. The error is a measured sag at the
 * midpoint of each triangle edge, not a global bound for an entire patch.
 * Sample both iso directions and the actual display diagonal. */
export function surfaceMesh(s:Surface,tolerance:number):SurfaceMesh{
  let nu=Math.min(maxGrid,s.nu===1?1:s.nu*2),nv=Math.min(maxGrid,s.nv===1?1:s.nv*2);
  const maxResidual=Math.max(0,...(s.anchors??[]).map(([u,v,p])=>distance(safe(s.at(u,v)),p)));
  if(maxResidual>1e-5)throw Error('Не удалось провести поверхность через заданные точки');
  for(;;){
    const points=sample(nv,v=>sample(nu,u=>safe(s.at(u,v)))).flat();
    let eu=0,ev=0,diagonal=0;
    for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){
      const index=j*(nu+1)+i,a=points[index];
      const check=(u:number,v:number,p:V)=>distance(safe(s.at(u/nu,v/nv)),mix(a,p,.5));
      if(i<nu)eu=Math.max(eu,check(i+.5,j,points[index+1]));
      if(j<nv)ev=Math.max(ev,check(i,j+.5,points[index+nu+1]));
      if(i<nu&&j<nv)diagonal=Math.max(diagonal,check(i+.5,j+.5,points[index+nu+2]));
    }
    const maxSag=Math.max(eu,ev,diagonal);
    const splitU=eu>tolerance||diagonal>tolerance&&ev<=tolerance;
    const splitV=ev>tolerance||diagonal>tolerance&&eu<=tolerance;
    if((splitU&&nu<maxGrid)||(splitV&&nv<maxGrid)){
      if(splitU)nu=Math.min(maxGrid,nu*2);
      if(splitV)nv=Math.min(maxGrid,nv*2);
      continue;
    }
    const indices:number[]=[];
    let area=0;
    function triangle(i:number,j:number,k:number){
      const size=length(cross(sub(points[j],points[i]),sub(points[k],points[i])))/2;
      if(size<1e-12)return;
      area+=size;indices.push(i,j,k);
    }
    for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){
      const a=j*(nu+1)+i,b=a+1,c=a+nu+2,d=c-1;
      triangle(a,b,c);triangle(a,c,d);
    }
    if(!indices.length||area<1e-8)throw Error('Поверхность выродилась. Проверьте сечения и направление.');
    return {points,indices,area,maxSag,maxResidual,tolerance,columns:nu+1,rows:nv+1,loopU:!!s.loopU,loopV:!!s.loopV};
  }
}
export function geometryFor(surface:Surface,tolerance:number):Geometry{
  const mesh=surfaceMesh(surface,tolerance);
  const paths:V[][]=[];
  for(const fixedU of [false,true]){
    const count=fixedU?mesh.rows:mesh.columns;
    const lines=fixedU?mesh.columns:mesh.rows;
    const total=Math.min(6,lines-1);
    for(let line=0;line<=total;line++){
      const k=Math.round(line*(lines-1)/total);
      paths.push(Array.from({length:count},(_,i)=>mesh.points[fixedU?i*mesh.columns+k:k*mesh.columns+i]));
    }
  }
  return {paths,surface:mesh};
}
