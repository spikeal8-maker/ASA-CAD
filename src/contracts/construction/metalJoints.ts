import type {Item,Block} from '../objects';
import {add,num,pt,xyz,type Geometry,type Tool,type V} from './geometry';

/** Close the end of one upright wall with the other. The material skins
 * share a base. Eliminate internal quads before tessellation, so even a
 * zero-gap corner is one closed body and has no coplanar internal faces. */
export const corner:Tool={
  title:'Замыкание углов',native:'FusionSheetMetalCornerCommand',
  fields:[pt('Начало основания'),num('Длина X, мм',40),num('Ширина Y, мм',30),num('Толщина, мм',1),
    num('Высота стенки X, мм',12),num('Высота стенки Y, мм',12),num('Зазор между торцами, мм',.3),
    num('Нахлёст стенки X, мм',1)],
  build(f){
    const p=f.v(0),a=f.pos(1),b=f.pos(2),t=f.pos(3),h=f.pos(4),k=f.pos(5),g=f.n(6),over=f.n(7);
    if(!(a>t&&b>t+g)||g<0)throw Error('Для стенок нужны основание шире толщины и неотрицательный зазор меньше ширины минус толщина.');
    if(over<0||over>t||(!g&&!over))throw Error('Укажите нахлёст от 0 до толщины листа. Для нулевого зазора нужен положительный нахлёст.');
    const unique=(values:number[])=>[...new Set(values)].sort((u,v)=>u-v);
    const xs=unique([0,t-over,t,a]),ys=unique([0,t,t+g,b]),zs=unique([0,t,t+h,t+k]);
    const walls=new Map<string,V[]>();
    const quad=(key:string,corners:V[])=>{
      if(!walls.delete(key))walls.set(key,corners.map(q=>add(p,q)));
    };
    for(let i=1;i<xs.length;i++)for(let j=1;j<ys.length;j++)for(let l=1;l<zs.length;l++){
      const x=xs[i-1],y=ys[j-1],z=zs[l-1],X=xs[i],Y=ys[j],Z=zs[l];
      if(z>=t&&!(x>=t-over&&Y<=t&&Z<=t+h)&&!(y>=t+g&&X<=t&&Z<=t+k))continue;
      quad('x'+[i-1,j,l],[[x,y,z],[x,y,Z],[x,Y,Z],[x,Y,z]]);
      quad('x'+[i,j,l],[[X,y,z],[X,Y,z],[X,Y,Z],[X,y,Z]]);
      quad('y'+[i,j-1,l],[[x,y,z],[X,y,z],[X,y,Z],[x,y,Z]]);
      quad('y'+[i,j,l],[[x,Y,z],[x,Y,Z],[X,Y,Z],[X,Y,z]]);
      quad('z'+[i,j,l-1],[[x,y,z],[x,Y,z],[X,Y,z],[X,y,z]]);
      quad('z'+[i,j,l],[[x,y,Z],[X,y,Z],[X,Y,Z],[x,Y,Z]]);
    }
    const faces=[...walls.values()];
    return {faces,paths:faces.map(face=>[...face,face[0]])} satisfies Geometry;
  },
};

export function plainSheet(i:Item):i is Block{
  const s=i.shape;
  return !!s&&!s.cut&&!i.hidden&&!i.locked&&!s.angle&&!s.basis&&!s.deform&&!s.radius&&
    (s.kind==='box'||i.construction?.tool==='sheet');
}

/** Match a horizontal XY plate and an upright YZ plate at the +X end.
 * The outer endpoints are fixed. Both nearby ends are trimmed/extended to
 * the tangent points of the chosen inside radius. */
export function jointFields(first:Item,second:Item,radius?:number,k=.44){
  if(first.id===second.id||!plainSheet(first)||!plainSheet(second))throw Error('Выберите два разных прямоугольных листа без поворота.');
  const a=first.shape,b=second.shape,t=a.height,w=a.length;
  const left=a.x-a.width/2,right=b.x+b.width/2;
  const span=right-left,rise=second.z+b.height-first.z;
  if(Math.abs(w-b.length)>1e-6||Math.abs(a.y-b.y)>1e-6||Math.abs(t-b.width)>1e-6||
    a.x+a.width/2>right+1e-6||second.z<first.z-1e-6||Math.min(a.width,b.height,w)<=t)
    throw Error('Нужны листы XY и YZ с общей шириной по Y и одинаковой толщиной. Второй лист справа по X и направлен вверх.');
  const r=radius??Math.min(2*t,(Math.min(span,rise)-t)/3);
  const x=span-r-t,z=rise-t-r;
  if(!(x>0&&z>0&&r>0))throw Error('Уменьшите радиус соединения.');
  return [xyz([left,a.y-w/2,first.z]),String(w),String(t),String(r),String(x),String(z),'90',String(k)];
}
