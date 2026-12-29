import {add,cross,length,scale,sub,unit,type V} from './geometry';
import type {Surface} from './sectionSpline';

export type Axis='u'|'v';
export type SurfaceEdit=
  | {kind:'reverse'}
  | {kind:'parallelSheet';amount:number}
  | {kind:'cutSheet'|'extended';axis:Axis;amount:number;end:boolean};
export const editTools=['reverse','parallelSheet','cutSheet','extended','untrim','splitSheet'];
const token='@uv1';
export const withSurfaceTag=(s:unknown)=>typeof s==='string'&&(s===token||s.startsWith(token+':'));
export function history(values:string[]):SurfaceEdit[]{
  const tag=values.at(-2);
  if(!withSurfaceTag(tag))throw Error('Нет параметров гладкой поверхности');
  if(tag===token)return [];
  let ops:SurfaceEdit[];
  try{ops=JSON.parse(tag!.slice(token.length+1));}catch{throw Error('Некорректная запись обработки поверхности');}
  if(!Array.isArray(ops)||!ops.length||ops.length>16)throw Error('Допустимо до 16 изменений поверхности');
  let offset=0,extended=0;
  for(const op of ops){
    if(op?.kind==='reverse')continue;
    if(!op||!Number.isFinite(op.amount))throw Error('Укажите числовой параметр обработки');
    if(op.kind==='parallelSheet'){
      if(!op.amount||Math.abs(op.amount)>1e6)throw Error('Укажите ненулевое смещение в мм');
      if(++offset>1)throw Error('Измените существующее смещение вместо повторного смещения');
      continue;
    }
    if(!['cutSheet','extended'].includes(op.kind)||!['u','v'].includes(op.axis)||typeof op.end!=='boolean')
      throw Error('Укажите U или V и сторону');
    if(!(op.amount>0&&op.amount<1))throw Error('Укажите значение больше 0 и меньше 100 %');
    if(op.kind==='extended'&&++extended>2)throw Error('Измените одно из двух существующих продлений');
  }
  return ops;
}
export function editedValues(values:string[],ops:SurfaceEdit[]){
  const out=[...values];
  out[out.length-2]=token+(ops.length?':'+JSON.stringify(ops):'');
  history(out);
  return out;
}
export function splitValues(values:string[],axis:Axis,amount:number){
  const before=history(values);
  return [false,true].map(end=>editedValues(values,[...before,{kind:'cutSheet',axis,amount,end}]));
}
export function caption(op:SurfaceEdit){
  if(op.kind==='reverse')return 'Обратить нормаль';
  if(op.kind==='parallelSheet')return 'Смещение '+op.amount+' мм';
  const span=op.kind==='extended'?'Продлить':'Сохранить';
  return span+' '+(op.end?'конец':'начало')+' '+op.axis.toUpperCase()+' · '+ +(100*op.amount).toFixed(6)+' %';
}
export function span(op:Exclude<SurfaceEdit,{kind:'reverse'|'parallelSheet'}>){
  if(op.kind==='cutSheet')return op.end?[op.amount,1]:[0,op.amount];
  return op.end?[0,1+op.amount]:[-op.amount,1];
}
export function normal(s:Surface,u:number,v:number){
  const step=1e-5;
  const tangent=(t:number,at:(x:number)=>V)=>{
    if(t>=step&&t<=1-step)return unit(sub(at(t+step),at(t-step)));
    const h=t<step?step:-step,p=at(t);
    // Keep a second-order derivative at the boundary, too. A one-sided
    // chord displaces an offset's edge, especially on a tight fillet.
    return unit(scale(sub(scale(sub(at(t+h),p),4),sub(at(t+2*h),p)),Math.sign(h)));
  };
  const a=tangent(u,x=>s.at(x,v)),b=tangent(v,y=>s.at(u,y));
  return unit(cross(a,b));
}
export function applySurfaceEdit(s:Surface,op:SurfaceEdit):Surface{
  const {nu,nv,loopU,loopV}=s;
  if(op.kind==='reverse')return {nu,nv,loopU,loopV,at:(u,v)=>s.at(1-u,v)};
  if(op.kind==='parallelSheet')return {nu,nv,loopU,loopV,at:(u,v)=>add(s.at(u,v),scale(normal(s,u,v),op.amount))};
  const uAxis=op.axis==='u';
  if(op.kind==='extended'&&(uAxis?loopU:loopV))throw Error('По замкнутому направлению продление невозможно');
  const [a,b]=span(op);
  const at=(u:number,v:number):V=>{
    const point=(t:number)=>uAxis?s.at(t,v):s.at(u,t);
    const t=a+(b-a)*(uAxis?u:v);
    if(t>=0&&t<=1)return point(t);
    // Tangent continuation from the endpoint. The finite difference uses
    // a one-sided three-point stencil to avoid halving the tangent there.
    const end=t<0?0:1,h=t<0?1e-5:-1e-5;
    const p=point(end),q=point(end+h),r=point(end+2*h);
    const d=scale(sub(scale(sub(q,p),4),sub(r,p)),.5/h);
    if(length(d)<1e-8)throw Error('На границе не определена касательная');
    return add(p,scale(d,t-end));
  };
  return {nu,nv,loopU:loopU&&!uAxis,loopV:loopV&&uAxis,at};
}

/** Transform the polynomial knot partitions into the edited UV domain.
 * A tangent extension keeps its own span at the old end parameter. */
export function editedKnots(axis:Axis,knots:number[],ops:SurfaceEdit[]){
  let result=knots;
  for(const op of ops){
    if(op.kind==='reverse'){
      if(axis==='u')result=result.map(x=>1-x).reverse();
    }else if(op.kind==='parallelSheet')throw Error('Смещение по нормали не является полиномиальной поверхностью');
    else if(op.axis===axis){
      const [a,b]=span(op);
      result=[0,...result.filter(k=>k>a+1e-10&&k<b-1e-10).map(k=>(k-a)/(b-a)),1];
    }
  }
  return result;
}
