import {sketchPlaneFrame, type CadPoint3, type CadSketchPlaneFrame} from '../sketchWorkplane';

export type V=CadPoint3;
export type FieldKind='point'|'direction'|'plane'|'line'|'path'|'number'|'text'|'circle'|'vertex';
export type Field=[label:string,kind:FieldKind,example:string];
export type Geometry={
  surface?:import('./surfaceMesh').SurfaceMesh;
  image?:import('./images').Raster;
  paths:V[][]; tips?:V[][]; points?:V[]; plane?:CadSketchPlaneFrame; axis?:[V,V];
  labels?:[V,string][]; faces?:V[][]; // Planar facets of a construction sheet, never solid material.
};
export type Tool={
  title:string; fields:Field[]; native?:string;
  build:(a:Values)=>Geometry;
};
export type Tools=Record<string,Tool>;
export const add=(a:V,b:V):V=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
export const scale=(a:V,t:number):V=>[a[0]*t,a[1]*t,a[2]*t];
export const sub=(a:V,b:V)=>add(a,scale(b,-1));
export const dot=(a:V,b:V)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const cross=(a:V,b:V):V=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const length=(a:V)=>Math.hypot(...a);
export const unit=(a:V)=>{const n=length(a);if(!(n>1e-8))throw Error('Направление не определено. Проверьте точки и параллельность');return scale(a,1/n);};
export const angle=(a:V,b:V)=>Math.acos(Math.min(1,Math.max(-1,dot(unit(a),unit(b)))));
export const mix=(a:V,b:V,t:number)=>add(a,scale(sub(b,a),t));
export const rotate=(a:V,normal:V,rad:number)=>{
  const n=unit(normal);
  return add(add(scale(a,Math.cos(rad)),scale(cross(n,a),Math.sin(rad))),scale(n,dot(a,n)*(1-Math.cos(rad))));
};
export const xyz=(v:V)=>v.map(n=>+n.toFixed(9)).join(' ');
export const sample=<T=V>(n:number,point:(t:number)=>T)=>Array.from({length:n+1},(_,i)=>point(i/n));
export const pt=(label='Точка',s='0 0 0'):Field=>[label,'point',s];
export const num=(label:string,s:number):Field=>[label,'number',String(s)];
export const dir=(label='Направление',s='0 0 1'):Field=>[label,'direction',s];
export const edge=(label='Ребро',s='0 0 0; 40 0 0'):Field=>[label,'line',s];
export const path=(label='Точки кривой',s='0 0 0; 20 12 0; 40 0 0'):Field=>[label,'path',s];
export const plane=(label='Плоскость',s='0 0 0; 0 0 1'):Field=>[label,'plane',s];
export const textField=(label:string,s:string):Field=>[label,'text',s];
export const circle:Field=['Центр и точка на окружности','circle','0 0 0; 10 0 0'];
export const count=(n:number,min:number,max:number)=>{
  if(!Number.isInteger(n)||n<min||n>max)throw Error('Введите целое число от '+min+' до '+max);
  return n;
};
function numberValue(s:string){
  if(!/^[+-]?(?:\d+(?:[,.]\d*)?|[,.]\d+)(?:[eE][+-]?\d+)?$/.test(s.trim()))throw Error('Введите число');
  const n=Number(s.replace(',','.'));
  if(!Number.isFinite(n)||Math.abs(n)>1e6)throw Error('Проверьте диапазон значений');
  return n;
}
export class Values {
  constructor(readonly raw:string[]){}
  n(i:number){return numberValue(this.raw[i]);}
  pos(i:number){const n=this.n(i);if(n<=0)throw Error('Значение должно быть положительным');return n;}
  rad(i:number){return this.n(i)*Math.PI/180;}
  list(i:number,min=2,max=128):V[]{
    const blocks=this.raw[i].trim().split(/[;\n]/);
    if(blocks.length<min||blocks.length>max)throw Error(min===max?'Число троек координат — '+min:'Укажите от '+min+' до '+max+' точек');
    return blocks.map(block=>{
      const v=block.trim().split(/\s+/);
      if(v.length!==3)throw Error('Введите X Y Z через пробел');
      return [numberValue(v[0]),numberValue(v[1]),numberValue(v[2])];
    });
  }
  v(i:number){return this.list(i,1,1)[0];}
  line(i:number):[V,V]{
    const [a,b]=this.list(i,2,2);
    return [a,unit(sub(b,a))];
  }
  plane(i:number):[V,V]{
    const [a,n]=this.list(i,2,2);
    return [a,unit(n)];
  }
}
export function planar(p:V,n:V):Geometry {
  const frame=sketchPlaneFrame(unit(n),p);
  const a=scale(frame.u,25), b=scale(frame.v,20);
  const ring=[sub(sub(p,a),b),sub(add(p,a),b),add(add(p,a),b),add(sub(p,a),b)];
  return {plane:frame,paths:[[...ring,ring[0]],[p,add(p,scale(frame.normal,9))]],faces:[ring]};
}
export function axis(p:V,d:V):Geometry{
  const n=unit(d);
  return {axis:[p,n],paths:[[sub(p,scale(n,45)),add(p,scale(n,45))]]};
}
export function dots(...points:V[]):Geometry{return {points,paths:[]};}
export function intersectPlane([a,u]:[V,V],[b,n]:[V,V]){
  const d=dot(u,n);
  if(Math.abs(d)<1e-8)throw Error('Ребро параллельно плоскости');
  return add(a,scale(u,dot(sub(b,a),n)/d));
}
export function intersection([p,n]:[V,V],[q,m]:[V,V]):[V,V]{
  const u=unit(cross(n,m));
  return [intersectPlane([p,cross(u,n)],[q,m]),u];
}
export function along(line:V[],percent:number):[V,V]{
  if(percent<0||percent>100)throw Error('Положение задаётся от 0 до 100 %');
  const sides=line.slice(1).map((p,i)=>length(sub(p,line[i])));
  let d=sides.reduce((a,b)=>a+b,0)*percent/100;
  for(const [i,l] of sides.entries()){
    if(l<1e-8)continue;
    if(d<=l+1e-7)return [mix(line[i],line[i+1],d/l),unit(sub(line[i+1],line[i]))];
    d-=l;
  }
  throw Error('Нужна траектория ненулевой длины');
}
