import {angle,distance,polar,type Point,type DraftGeometry,type DraftEntity as Entity} from './drafting';

export const tau = 2 * Math.PI;
export const delta = (a: Point, b: Point): Point => [b[0]-a[0], b[1]-a[1]];
export const add = (a: Point, b: Point): Point => [a[0]+b[0], a[1]+b[1]];
export const midpoint = (a: Point,b: Point): Point => [(a[0]+b[0])/2,(a[1]+b[1])/2];
export const dot = (a: Point,b: Point) => a[0]*b[0]+a[1]*b[1];
export const isLinear = (g: DraftGeometry) => g.type === 'line' || g.type === 'axis';

export function vertices(g: DraftGeometry): Point[] {
  const [a,b] = g.points;
  if (g.type === 'rectangle') return [a,[b[0],a[1]],b,[a[0],b[1]],a];
  if (g.type === 'polygon') {
    const n = g.sides!;
    return Array.from({length:n+1},(_,i) => polar(a, distance(a,b), angle(a,b)+i*tau/n));
  }
  if (isLinear(g) || g.type === 'polyline') return g.points;
  return [];
}

export const eps=1e-6;
export const unit=(t:number)=>polar([0,0],1,t);
export const normal=(a:Point,b:Point)=>angle(a,b)+Math.PI/2;
export const radius=(e:Entity)=>distance(e.points[0],e.points[1]);
export const turn=(a:number,b:number)=>(b-a+tau)%tau;
export function closest<T>(list:T[],score:(x:T)=>number){
  if(!list.length)throw Error('Для выбранных объектов нет решения');
  return list.reduce((a,b)=>score(a)<score(b)?a:b);
}
export function at(e:Entity,t:number):Point{
  const [a,b,c]=e.points;
  if(isLinear(e))return polar(a,t*radius(e),angle(a,b));
  const sweep=c?turn(angle(a,b),angle(a,c)):tau;
  return polar(a,radius(e),angle(a,b)+sweep*t);
}
export function parameter(e:Entity,p:Point){
  const [a,b,c]=e.points;
  if(isLinear(e)){
    const t=dot(delta(a,p),unit(angle(a,b)))/radius(e);
    return e.style==='auxiliary'?t:Math.max(0,Math.min(1,t));
  }
  const t=turn(angle(a,b),angle(a,p));
  if(!c)return t/tau;
  const sweep=turn(angle(a,b),angle(a,c));
  return t<=sweep?t/sweep:distance(p,b)<distance(p,c)?0:1;
}
export function corner(e:DraftGeometry,ref:DraftGeometry|undefined,p:Point,r:number,round:boolean):DraftGeometry[] {
  let a:Point,b:Point,o:Point,rest:Point[]=[];
  if(e.type==='rectangle'){
    const v=vertices(e).slice(0,4);
    o=v.reduce((x,y)=>distance(x,p)<distance(y,p)?x:y);
    const i=v.indexOf(o);
    a=v[(i+3)%4];b=v[(i+1)%4];rest=[v[(i+2)%4]];
  }else if(ref&&isLinear(e)&&isLinear(ref)) {
    const common=e.points.find(q=>ref.points.some(t=>distance(q,t)<1e-5));
    if(!common)throw Error('Нужны отрезки с общей вершиной');
    o=common;a=e.points.find(x=>x!==common)!;b=ref.points.find(x=>distance(x,o)>1e-5)!;
  }else throw Error('Укажите два отрезка или прямоугольник');
  const t=angle(o,a), sweep=Math.atan2(Math.sin(angle(o,b)-t),Math.cos(angle(o,b)-t));
  const half=Math.abs(sweep/2), gap=round?r/Math.tan(half):r;
  if(!(gap>1e-5)||half<1e-5||Math.PI/2-half<1e-5||gap>=Math.min(distance(o,a),distance(o,b)))
    throw Error('Проверьте величину и длины сторон');
  const x=polar(o,gap,t),y=polar(o,gap,t+sweep);
  const piece=(points:Point[],type:DraftGeometry['type']='line'):DraftGeometry=>({type,points,style:e.style,layer:e.layer});
  const center=polar(o,r/Math.sin(half),t+sweep/2);
  return [rest.length?piece([y,b,...rest,a,x],'polyline'):piece([a,x]),
    ...(!rest.length?[piece([y,b])]:[]),round?piece(sweep>0?[center,y,x]:[center,x,y],'arc'):piece([x,y])];
}
