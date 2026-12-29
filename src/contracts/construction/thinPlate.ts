import type {V} from './geometry';
import type {Surface} from './sectionSpline';

/** Interpolating thin plate spline z(x,y). The affine tail reproduces a
 * plane exactly. Normalize with one common length so the metric is isotropic. */
export function thinPlate(points:V[]):Surface{
  const x=points.map(p=>p[0]),y=points.map(p=>p[1]);
  const x0=Math.min(...x),y0=Math.min(...y),w=Math.max(...x)-x0,h=Math.max(...y)-y0;
  if(Math.min(w,h)<1e-8)throw Error('Для пласта нужны точки с разбросом по X и Y');
  const scale=Math.max(w,h),n=points.length;
  const data=points.map(([x,y,z])=>[(x-x0)/scale,(y-y0)/scale,z]);
  const basis=(r2:number)=>r2>0?.5*r2*Math.log(r2):0;
  const rhs=data.map(([x,y,z],i)=>{
    const row=data.map(([p,q],j)=>{
      const r2=(x-p)**2+(y-q)**2;
      if(j!==i&&r2<1e-16)throw Error('Проверьте повторяющиеся точки XY');
      return basis(r2);
    });
    return [...row,1,x,y,z];
  });
  const m=n+3;
  for(let i=0;i<3;i++)rhs.push([...data.map((_,j)=>rhs[j][n+i]),0,0,0,0]);
  for(let j=0;j<m;j++){
    let k=j;
    for(let i=j+1;i<m;i++)if(Math.abs(rhs[i][j])>Math.abs(rhs[k][j]))k=i;
    if(Math.abs(rhs[k][j])<1e-12)throw Error('Неоднозначная поверхность. Проверьте расстояния между точками XY.');
    [rhs[j],rhs[k]]=[rhs[k],rhs[j]];
    const pivot=rhs[j][j];
    for(let b=j;b<=m;b++)rhs[j][b]/=pivot;
    for(let i=0;i<m;i++){
      if(i===j)continue;
      const factor=rhs[i][j];
      for(let b=j;b<=m;b++)rhs[i][b]-=factor*rhs[j][b];
    }
  }
  const weights=rhs.map(r=>r[m]);
  return {nu:4,nv:4,anchors:points.map(p=>[(p[0]-x0)/w,(p[1]-y0)/h,p]),at:(u,v)=>{
    const x=u*w/scale,y=v*h/scale;
    let z=weights[n]+weights[n+1]*x+weights[n+2]*y;
    for(let i=0;i<n;i++)z+=weights[i]*basis((x-data[i][0])**2+(y-data[i][1])**2);
    return [x0+u*w,y0+v*h,z];
  }};
}
