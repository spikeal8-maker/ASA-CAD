import {baseLayer} from '../../../contracts/draftLayers';
import {angle,distance,polar,type DraftGeometry as G,type DraftEntity as Entity,type Point} from '../../../contracts/drafting';
import {delta,dot,isLinear,vertices} from './geometry';
import {at,eps,normal,parameter,radius,turn,unit} from './curveMath';

export const sameLayer=(a:Entity,b:Entity)=>(a.layer??baseLayer)===(b.layer??baseLayer);
export function intersection(a:Point,b:Point,c:Point,d:Point){
  const n=unit(normal(c,d)),v=unit(angle(a,b)),k=dot(v,n);
  if(Math.abs(k)<eps)throw Error('Прямые параллельны');
  return polar(a,dot(delta(a,c),n)/k,angle(a,b));
}
export function align(edge:Entity,target:Entity,p:Point){
  const [a,b]=target.points,[x,y]=edge.points,q=intersection(a,b,x,y);
  return {...target,points:distance(p,a)<distance(p,b)?[q,b]:[a,q]};
}
export function cut(e:Entity,a:Point,b:Point){
  const [lo,hi]=[parameter(e,a),parameter(e,b)].sort((x,y)=>x-y);
  if(lo<eps||hi>1-eps||hi-lo<eps)throw Error('Нужны две разные точки внутри кривой');
  const x=at(e,lo),y=at(e,hi),[o,s,t]=e.points;
  return [{...e,points:t?[o,s,x]:[o,x]},{...e,points:t?[o,y,t]:[y,s]}];
}
export function restore(a:Entity,b:Entity):G{
  const [o,s,t]=a.points,[p,q,r]=b.points;
  if(isLinear(a)&&isLinear(b)){
    if([p,q].some(x=>Math.abs(dot(delta(o,x),unit(normal(o,s))))>eps))throw Error('Отрезки должны лежать на одной прямой');
    const order=(x:Point)=>dot(delta(o,x),unit(angle(o,s)));
    const sorted=[o,s,p,q].sort((x,y)=>order(x)-order(y));
    return {...a,points:[sorted[0],sorted[3]]};
  }
  if(a.type!=='arc'||b.type!=='arc'||distance(o,p)>eps||Math.abs(radius(a)-radius(b))>eps)
    throw Error('Нужны дуги одной окружности или два отрезка');
  const u=turn(angle(o,s),angle(o,t)),v=turn(angle(o,s),angle(o,q)),w=turn(angle(o,q),angle(o,r));
  if(v<u-eps||v+w>2*Math.PI+eps)throw Error('Дуги пересекаются');
  return {...a,points:v-u<2*Math.PI-v-w?[o,s,r]:[o,q,t]};
}
export function chain(e:Entity,list:Entity[]){
  const points=e.points.slice(),ids=[e.id];
  for(let side=0;side<2;side++){
    while(distance(points[0],points.at(-1)!)>eps){
      const p=points.at(-1)!;
      const matches=list.filter(g=>sameLayer(g,e)&&g.style===e.style&&isLinear(g)&&!ids.includes(g.id)&&g.points.some(q=>distance(q,p)<eps));
      if(matches.length>1)throw Error('В цепочке есть развилка');
      if(!matches.length)break;
      const g=matches[0];
      points.push(distance(g.points[0],p)<eps?g.points[1]:g.points[0]);ids.push(g.id);
    }
    points.reverse();
  }
  if(ids.length===1)throw Error('Нет примыкающих отрезков на слое');
  return {add:[{...e,type:'polyline' as const,points}],remove:ids};
}
export function undoCorner(e:Entity,list:Entity[]){
  const [x,y]=e.points.slice(-2);
  function attached(p:Point){
    const hits=list.filter(g=>g.id!==e.id&&sameLayer(g,e)&&(isLinear(g)||g.type==='polyline')&&
      (distance(g.points[0],p)<eps||distance(g.points.at(-1)!,p)<eps));
    if(hits.length!==1)throw Error('Укажите фаску или скругление между двумя сторонами');
    const g=hits[0],start=distance(g.points[0],p)<eps;
    return {g,start,next:start?g.points[1]:g.points.at(-2)!};
  }
  const a=attached(x),b=attached(y),q=intersection(x,a.next,y,b.next);
  if(a.g===b.g){
    const points=a.g.points.slice();points[0]=q;points[points.length-1]=q;
    return {add:[{...a.g,points}],remove:[e.id,a.g.id]};
  }
  return {add:[a,b].map(({g,start})=>{
    const points=g.points.slice();points[start?0:points.length-1]=q;
    return {...g,points};
  }),remove:[e.id,a.g.id,b.g.id]};
}
export function bounds(g:Entity){
  const [o,b,c]=g.points;
  if(g.type==='ellipse')return [b,[2*o[0]-b[0],2*o[1]-b[1]] as Point];
  if(g.type==='circle'||g.type==='arc'){
    const extrema=[0,1,2,3].map(i=>polar(o,radius(g),Math.PI*i/2));
    return c?[b,c,...extrema.filter(p=>turn(angle(o,b),angle(o,p))<=turn(angle(o,b),angle(o,c)))]:extrema;
  }
  return g.type==='point'?[o]:vertices(g);
}
