import {angle,distance,polar,validateGeometry,type DraftGeometry,type DraftEntity,type Point,type Stroke} from '../../../contracts/drafting';
import {add,delta,dot,isLinear,midpoint,tau} from './geometry';

const center='Центр', start='Начальная точка', end='Конечная точка', through='Точка на кривой';
export const construction={
  circleTwo:['Первый конец диаметра','Второй конец диаметра'],
  circleThree:[through,'Вторая точка','Третья точка'],
  arcThree:[start,through,end],
  centerRect:[center,'Вершина'],
  tiltedRect:[start,'Вторая вершина основания','Точка на противоположной стороне'],
  halfPoint:[start,end],
  bisector:['Вершина угла','Точка на первой стороне','Точка на второй стороне'],
  normalMid:[start,end],
  guideX:['Точка на горизонтали'],guideY:['Точка на вертикали'],
  parallelLine:[start,'Укажите длину и направление'],
  normalLine:[start,'Укажите длину и направление'],
  tangentLine:['Внешняя точка','Укажите сторону касания'],
  triEllipse:[center,'Точка на вертикали правой или левой вершины','Точка на горизонтали верхней или нижней вершины'],
  diamond:['Первая вершина','Противоположная вершина','Полуширина ромба'],
};
export type Construction=keyof typeof construction;
export const isConstruction=(mode:string):mode is Construction=>Object.hasOwn(construction,mode);
export const reference=(mode:Construction)=>mode==='tangentLine'?'Укажите окружность':
  mode==='parallelLine'||mode==='normalLine'?'Выберите базовый отрезок':'';

function circumcenter(a:Point,b:Point,c:Point):Point {
  const u=delta(a,b),v=delta(a,c);
  const d=2*(u[0]*v[1]-u[1]*v[0]);
  if(Math.abs(d)<1e-8)throw Error('Выберите три разные точки вне одной прямой');
  const m=dot(u,u),n=dot(v,v);
  return add(a,[(m*v[1]-n*u[1])/d,(n*u[0]-m*v[0])/d]);
}

export function checkBase(mode:Construction,e?:DraftEntity) {
  if(!e||(mode==='tangentLine'?e.type!=='circle':!isLinear(e)))throw Error(reference(mode));
  return e;
}

export function construct(mode:Construction,points:Point[],style:Stroke,layer?:string,base?:DraftEntity):DraftGeometry {
  const [a,b,c]=points;
  function shape(type:DraftGeometry['type'],p:Point[],stroke=style):DraftGeometry{
    const g={type,points:p,style:stroke,...(layer?{layer}:{})};
    validateGeometry(g);return g;
  }
  if(mode==='guideX'||mode==='guideY')return shape('line',[a,add(a,mode==='guideX'?[1,0]:[0,1])],'auxiliary');
  if(mode==='triEllipse')return shape('ellipse',[a,[b[0],c[1]]]);
  if(mode==='centerRect')return shape('rectangle',[add(a,delta(b,a)),b]);
  if(mode==='circleThree'||mode==='arcThree'){
    const o=circumcenter(a,b,c);
    if(mode==='circleThree')return shape('circle',[o,a]);
    const ccw=(p:Point)=>(angle(o,p)-angle(o,a)+tau)%tau;
    return shape('arc',ccw(b)<ccw(c)?[o,a,c]:[o,c,a]);
  }
  if(reference(mode)){
    const [o,p]=checkBase(mode,base).points;
    if(mode==='tangentLine'){
      const r=distance(o,p),d=distance(o,a);
      if(d<=r)throw Error('Начало касательной должно лежать вне окружности');
      const t=angle(o,a),s=Math.acos(r/d);
      const l=polar(o,r,t+s),h=polar(o,r,t-s);
      return shape('line',[a,distance(l,b)<distance(h,b)?l:h]);
    }
    const dir=angle(o,p)+(mode==='normalLine'?Math.PI/2:0);
    return shape('line',[a,polar(a,dot(delta(a,b),polar([0,0],1,dir)),dir)]);
  }
  if(distance(a,b)<1e-5)throw Error('Точки должны различаться');
  const mid=midpoint(a,b),normal=angle(a,b)+Math.PI/2;
  switch(mode){
    case 'halfPoint':return shape('point',[mid]);
    case 'circleTwo':return shape('circle',[mid,a]);
    case 'normalMid':return shape('line',[mid,polar(mid,1,normal)],'auxiliary');
    case 'bisector':{
      if(distance(a,c)<1e-5)throw Error('Укажите вторую сторону угла');
      const t=angle(a,b),s=angle(a,c);
      const turn=Math.atan2(Math.sin(s-t),Math.cos(s-t));
      return shape('line',[a,polar(a,1,t+turn/2)],'auxiliary');
    }
    case 'tiltedRect':case 'diamond':{
      const h=dot(delta(a,c),polar([0,0],1,normal));
      if(Math.abs(h)<1e-5)throw Error('Укажите точку вне основания');
      return shape('polyline',mode==='diamond'?[a,polar(mid,h,normal),b,polar(mid,-h,normal),a]:
        [a,b,polar(b,h,normal),polar(a,h,normal),a]);
    }
    default:throw Error('Проверьте способ построения');
  }
}
