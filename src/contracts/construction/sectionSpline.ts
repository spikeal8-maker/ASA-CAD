import {add,length,mix,scale,sub,type V} from './geometry';

export type Surface={
  at(u:number,v:number):V;
  nu:number;nv:number;
  loopU?:boolean;loopV?:boolean;
  anchors?:[number,number,V][];
};
export function distinct(points:V[]){
  if(points.length<2||points.some((p,i)=>i>0&&length(sub(p,points[i-1]))<1e-8))
    throw Error('Укажите разные соседние точки в каждом сечении');
}
export const closed=(points:V[])=>length(sub(points[0],points.at(-1)!))<1e-8;

/** Natural interpolating cubic on the unit-spaced section knots.
 * Open: solve the tridiagonal equations for endpoint and internal tangents.
 * Closed: solve the strictly diagonally dominant periodic system by Jacobi;
 * the residual contracts by 1/2 per iteration. Share the end tangent so
 * both the position and tangent agree at the seam. */
function tangents(points:V[],periodic:boolean){
  const n=points.length-1;
  if(periodic){
    if(n<3)throw Error('Для замкнутого сечения нужны как минимум три вершины');
    const rhs=points.slice(0,n).map((_,i)=>scale(sub(points[i+1],points[(i+n-1)%n]),3));
    let d=rhs.map(p=>scale(p,.25));
    for(let k=0;k<52;k++)d=rhs.map((p,i)=>scale(sub(p,add(d[(i+1)%n],d[(i+n-1)%n])),.25));
    d.push(d[0]);
    return d;
  }
  const b=[.5],d=[scale(sub(points[1],points[0]),1.5)];
  for(let i=1;i<=n;i++){
    const factor=1/((i===n?2:4)-b[i-1]);
    const rhs=scale(sub(points[Math.min(n,i+1)],points[i-1]),3);
    b.push(factor);
    d.push(scale(sub(rhs,d[i-1]),factor));
  }
  for(let i=n-1;i>=0;i--)d[i]=sub(d[i],scale(d[i+1],b[i]));
  return d;
}

export function interpolant(points:V[],periodic=false){
  if(points.length===2)return (t:number)=>mix(points[0],points[1],t);
  const n=points.length-1,d=tangents(points,periodic);
  return (t:number):V=>{
    const i=Math.max(0,Math.min(n-1,Math.floor(t*n))),q=t*n-i;
    const r=1-q;
    return add(mix(points[i],points[i+1],q*q*(3-2*q)),scale(sub(scale(d[i],r),scale(d[i+1],q)),q*r));
  };
}
export function curve(points:V[]){
  distinct(points);
  return interpolant(points,closed(points));
}

/** Interpolate every section, then interpolate across the resulting traces.
 * Unlike a point-to-point ruled strip, different profiles may have different
 * knot counts. A point on a section is recovered at its own exact parameter. */
export function sectionSurface(rows:V[][]):Surface{
  if(rows.length<2||rows.length>64)throw Error('Нужно от двух до 64 сечений');
  const loopU=closed(rows[0]);
  if(rows.some(row=>closed(row)!==loopU))throw Error('Все сечения должны быть либо замкнутые, либо открытые');
  const lines=rows.map(curve),nv=rows.length-1;
  for(let i=1;i<rows.length;i++){
    const a=rows[i-1],b=rows[i];
    if(a.length===b.length&&a.every((p,j)=>length(sub(p,b[j]))<1e-8))throw Error('Соседние сечения совпадают');
  }
  const cache=new Map<number,(v:number)=>V>();
  function at(u:number,v:number){
    let column=cache.get(u);
    if(!column){
      column=interpolant(lines.map(line=>line(u)));
      if(cache.size>=1024)cache.clear();
      cache.set(u,column);
    }
    return column(v);
  }
  const anchors=rows.flatMap((row,j)=>row.map((p,i):[number,number,V]=>[i/(row.length-1),j/nv,p]));
  return {at,loopU,nv,nu:Math.max(...rows.map(p=>p.length-1)),anchors};
}

/** Coons patch over four compatible spline boundaries. Each corner belongs
 * to both edge interpolants and is subtracted once by the bilinear term. */
export function coonsPatch(raw:V[]):Surface{
  const points=closed(raw)?raw:[...raw,raw[0]];
  const n=(points.length-1)/4;
  if(!Number.isInteger(n)||n<1)throw Error('Укажите четыре стороны с одинаковым числом точек. Общие вершины вводятся один раз.');
  const side=(i:number)=>points.slice(i*n,(i+1)*n+1);
  const a=curve(side(0)),b=curve(side(1)),c=curve(side(2).reverse()),d=curve(side(3).reverse());
  return {nu:n,nv:n,at:(u,v)=>sub(add(mix(a(u),c(u),v),mix(d(v),b(v),u)),
    mix(mix(points[0],points[n],u),mix(points[3*n],points[2*n],u),v))};
}
