import {add,cross,dot,intersectPlane,intersection,plane,pt,scale,sub,unit,type Tools,type V,type Values} from './geometry';

// Six planes around a seed must meet as a convex hexahedral cell.
// The seed identifies each retained half-space independent of face normal.
function fill(f:Values){
  const seed=f.v(0);
  const planes=Array.from({length:6},(_,i):[V,V]=>{
    const [a,n]=f.plane(i+1),d=dot(sub(seed,a),n);
    if(Math.abs(d)<1e-6)throw Error('Поместите точку строго внутри ячейки');
    return [a,d<0?n:scale(n,-1)];
  });
  const point=(i:number,j:number,k:number)=>{
    const p=intersectPlane(intersection(planes[i],planes[2+j]),planes[4+k]);
    if(planes.some(([q,n])=>dot(sub(p,q),n)>1e-6))
      throw Error('Укажите три пары противоположных плоскостей вокруг одной ячейки');
    return p;
  };
  const corners=[0,1].flatMap(i=>[0,1].flatMap(j=>[0,1].map(k=>point(i,j,k))));
  const faces=planes.map(([p,n])=>{
    const ring=corners.filter(q=>Math.abs(dot(sub(p,q),n))<1e-6);
    if(ring.length!==4)throw Error('Не найдена замкнутая шестигранная ячейка');
    const center=scale(ring.reduce(add),.25),u=unit(sub(ring[0],center)),v=cross(n,u);
    const angle=(a:V)=>Math.atan2(dot(v,sub(a,center)),dot(u,sub(a,center)));
    return ring.sort((a,b)=>angle(a)-angle(b));
  });
  return {faces,paths:faces.map(p=>[...p,p[0]]),points:[seed]};
}
export const boundary:Tools={
  cell:{title:'Заполнение границ',native:'SurfaceSculpt',fields:[
    pt('Точка внутри ячейки','0 0 5'),
    plane('Левая граница','-10 0 0; 1 0 0'),plane('Правая граница','10 0 0; 1 0 0'),
    plane('Передняя граница','0 -15 0; 0 1 0'),plane('Задняя граница','0 15 0; 0 1 0'),
    plane('Нижняя граница'),plane('Верхняя граница','0 0 10; 0 0 1'),
  ],build:fill},
};
