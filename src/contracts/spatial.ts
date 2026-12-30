import type {PatternRoute} from './patternRoute';
/** Right-handed bases. Vectors are the local axes expressed in model space. */
export type V3=[number,number,number];
export type Basis=[V3,V3,V3];
export type Frame={origin:V3;axes:Basis};
export type Pattern={count:number;stride:number;templateId?:string} & (
  {kind:'linear';step:V3}|{kind:'circular';origin:V3;axis:V3;angle:number;even?:boolean}|
  {kind:'positions';layout:'points'|'table'|'path';offsets:V3[];guide?:import('./patternGuide').PatternGuide;
    route?:PatternRoute;spacing?:number}
);
export type PositionedPattern=Extract<Pattern,{kind:'positions'}>;
export const identity:Basis=[[1,0,0],[0,1,0],[0,0,1]];
export const floor:Frame={origin:[0,0,0],axes:identity};
export const plus=(a:V3,b:V3):V3=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
export const times=(a:V3,n:number):V3=>[a[0]*n,a[1]*n,a[2]*n];
export const minus=(a:V3,b:V3)=>plus(a,times(b,-1));
export const dot=(a:V3,b:V3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const cross=(a:V3,b:V3):V3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const unit=(a:V3)=>times(a,1/Math.hypot(...a));
export const project=(a:Basis,v:V3):V3=>[dot(a[0],v),dot(a[1],v),dot(a[2],v)];
export const apply=(a:Basis,v:V3)=>plus(plus(times(a[0],v[0]),times(a[1],v[1])),times(a[2],v[2]));
export const compose=(a:Basis,b:Basis)=>b.map(v=>apply(a,v)) as Basis;
export const world=(f:Frame,v:V3)=>plus(f.origin,apply(f.axes,v));
export function spin(axis:V3,degrees:number):Basis {
  const r=degrees*Math.PI/180,c=Math.cos(r),s=Math.sin(r);
  return identity.map(v=>plus(plus(times(v,c),times(cross(axis,v),s)),times(axis,(1-c)*dot(axis,v)))) as Basis;
}
export const orientation=(p:{basis?:Basis;angle:number})=>compose(p.basis??identity,spin(identity[2],p.angle));
export function faceFrame(origin:V3,normal:V3):Frame {
  const z=unit(normal);
  const x=unit(cross(Math.abs(z[2])>.999?identity[1]:identity[2],z));
  return {origin,axes:[x,cross(z,x),z]};
}
export const vectorOK=(v:V3)=>Array.isArray(v)&&v.length===3&&v.every(n=>Number.isFinite(n)&&Math.abs(n)<=1e6);
export const axisOK=(v:V3)=>vectorOK(v)&&Math.abs(dot(v,v)-1)<1e-7;
export function frameOK(b:Basis){
  return Array.isArray(b)&&b.length===3&&b.every(axisOK)&&Math.abs(dot(b[0],b[1]))<1e-7&&
    Math.hypot(...minus(cross(b[0],b[1]),b[2]))<1e-7;
}
export function checkPattern(p:Pattern,length:number){
  if(!p||!Number.isInteger(p.count)||p.count<2||p.count>(p.kind==='positions'&&p.layout!=='path'?599:64)||
     'guide' in p&&p.guide!==undefined&&(p.kind!=='positions'||p.layout!=='path'||!!p.templateId||
        !p.guide||typeof p.guide.body!=='string'||!p.guide.body)||
     p.templateId!==undefined&&(typeof p.templateId!=='string'||!p.templateId||p.templateId.length>120)||
     !Number.isInteger(p.stride)||p.stride<1||
     p.stride*p.count!==length||!(p.kind==='linear'?vectorOK(p.step)&&Math.hypot(...p.step)>1e-6:
       p.kind==='positions'?['points','table','path'].includes(p.layout)&&
         Array.isArray(p.offsets)&&(p.layout==='path'?p.offsets.length>0&&p.offsets.length<=2048:
           p.offsets.length===p.count-1)&&p.offsets.every(vectorOK):
       p.kind==='circular'&&vectorOK(p.origin)&&axisOK(p.axis)&&(p.even===undefined||typeof p.even==='boolean')&&Number.isFinite(p.angle)&&Math.abs(p.angle)<=360&&Math.abs(p.angle%360)>1e-6))
    throw Error('Проверьте параметры массива');
  if(p.kind==='positions'){
    if(p.route!==undefined){
      if(p.layout!=='path'||p.templateId||p.guide||p.offsets.length!==p.count-1)throw Error('Неверные параметры связанного пути');
      checkRoute(p.route);
    }
    if(p.spacing!==undefined&&(p.layout!=='path'||!Number.isFinite(p.spacing)||p.spacing<=0||p.spacing>1e6))
      throw Error('Укажите положительный шаг пути');
    patternOffsets(p);
  }
}

const key=(id:unknown)=>typeof id==='string'&&id.length>0&&id.length<=180;

export function checkRoute(r:PatternRoute){
  const axes=r?.axes;
  if(!r||!Array.isArray(r.pieces)||r.pieces.length<1||r.pieces.length>128||typeof r.reverse!=='boolean'||
    r.pieces.some(s=>!s||!key(s.id)||!key(s.tool)||s.sketchId!==undefined&&!key(s.sketchId)||
      s.flip!==undefined&&typeof s.flip!=='boolean')||
    new Set(r.pieces.map(s=>s.id)).size!==r.pieces.length||
    r.scale!==undefined&&(!Number.isFinite(r.scale)||r.scale<=0||r.scale>1e6)||
    axes!==undefined&&(!Array.isArray(axes)||axes.length!==3||!axes.every(v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite))||
      !frameOK(dot(cross(axes[0],axes[1]),axes[2])<0?[axes[0],axes[1],times(axes[2],-1)]:axes)))
    throw Error('Проверьте состав траектории массива');
}

export function pathStep(distance:number,closed:boolean,count:number,spacing?:number){
  const step=spacing??distance/(closed?count:count-1);
  const end=step*(count-1);
  if(!Number.isFinite(step)||step<=0||end>distance+1e-7||closed&&end>=distance-1e-7)
    throw Error('Последний экземпляр выходит за путь или совпадает с первым. Уменьшите шаг либо число фигур.');
  return step;
}

/** Points are offsets from the source. A path additionally includes the
 * implicit starting point (0,0,0). A final zero closes the trajectory. */
export function patternOffsets(p:PositionedPattern):V3[]{
  let offsets=p.offsets;
  const resolved=p.route||p.guide?.kind==='rim'&&p.spacing||p.guide?.kind==='import'&&p.guide.arc;
  if(resolved&&offsets.length!==p.count-1)throw Error('Проверьте число точек на связанном пути');
  if(p.layout==='path'&&!resolved){
    const path:V3[]=[[0,0,0],...p.offsets];
    const size=p.offsets.map((v,i)=>Math.hypot(...minus(v,path[i])));
    if(size.some(d=>d<1e-7))throw Error('В траектории есть совпадающие соседние точки');
    const step=pathStep(size.reduce((a,b)=>a+b,0),Math.hypot(...path.at(-1)!)<1e-5,p.count,p.spacing);
    let k=0,distance=0;
    offsets=Array.from({length:p.count-1},(_,i)=>{
      const at=(i+1)*step;
      while(k<size.length-1&&distance+size[k]<at)distance+=size[k++];
      return plus(path[k],times(minus(path[k+1],path[k]),(at-distance)/size[k]));
    });
  }
  const keys=new Set<string>();
  for(const [i,v] of offsets.entries()){
    const key=v.map(x=>Math.round(x*1e7)).join(',');
    if(keys.has(key)||Math.hypot(...v)<1e-7)throw Error('Уберите совпадающую точку '+(i+1)+'.');
    keys.add(key);
  }
  return offsets;
}
