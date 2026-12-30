import {arcAt,conicAt,curves,helixAt,splineAt} from './construction/curves';
import {length,mix,sub,Values,type V} from './construction/geometry';

export type Span={size:number;at:(t:number)=>V};
export const gap=(a:V,b:V)=>length(sub(a,b));
export const reverse=(spans:Span[]):Span[]=>[...spans].reverse().map(({size,at})=>({size,at:(t:number)=>at(1-t)}));
export const segment=(a:V,b:V):Span=>({size:gap(a,b),at:t=>mix(a,b,t)});

/** Use the exact parametric evaluator at placement. Subdivide only to invert
 * length to parameter, including collinear cubic spans with non-uniform speed. */
export function byLength(point:Span['at']):Span {
  const d=[0],ts=[0];
  const split=(a:number,b:number,p:V,q:V,depth:number)=>{
    const t=(a+b)/2,m=point(t);
    if(depth<2||depth<13&&gap(m,mix(p,q,.5))>1e-4){
      split(a,t,p,m,depth+1);
      split(t,b,m,q,depth+1);
    }else{
      d.push(d[d.length-1]+gap(p,q));ts.push(b);
    }
  };
  split(0,1,point(0),point(1),0);
  const size=d[d.length-1];
  return {size,at:f=>{
    if(f<=0||f>=1)return point(f<=0?0:1);
    const pos=f*size;
    let a=0,b=d.length-1;
    while(b-a>1){
      const k=(a+b)>>1;
      if(d[k]<pos)a=k;else b=k;
    }
    return point(ts[a]+(ts[b]-ts[a])*(pos-d[a])/(d[b]-d[a]||1));
  }};
}

export function spatialSpans(tool:string,values:string[]):Span[]{
  if(!Object.hasOwn(curves,tool)||tool==='group')throw Error('Для массива нужна пространственная кривая');
  const f=new Values(values);
  const [p]=curves[tool].build(f).paths;
  if(!p||p.length<2)throw Error('Нет участков траектории');
  const [a,b,c]=['arc','conic'].includes(tool)?f.list(0,3,3):p;
  switch(tool){
    case 'arc':return [arcAt(a,b,c)];
    case 'helix':{
      const r=f.pos(1),h=f.n(2),n=f.pos(3);
      return [{size:n*Math.hypot(2*Math.PI*r,h),at:helixAt(f.v(0),r,h,n)}];
    }
    case 'conic':return [byLength(conicAt(a,b,c,f.pos(1)))];
    case 'spline':{
      const points=f.list(0,3);
      return points.slice(1).map((_,i)=>byLength(splineAt(points,i+1)));
    }
    case 'round':return [segment(a,b),arcAt(b,p[Math.floor(p.length/2)],p[p.length-2]),segment(p[p.length-2],p[p.length-1])];
    default:return p.slice(1).map((q,i)=>segment(p[i],q));
  }
}

export function joinSpans(parts:Span[][]) {
  const spans=parts.flat();
  if(!spans.length||spans.some(s=>!Number.isFinite(s.size)||s.size<1e-7))throw Error('Путь содержит вырожденный участок');
  const start=spans[0].at(0);
  for(let i=1;i<spans.length;i++){
    if(gap(spans[i-1].at(1),spans[i].at(0))>1e-5)
      throw Error('Разрыв траектории. Совместите конец участка с началом следующего.');
  }
  const end=spans[spans.length-1].at(1),closed=gap(start,end)<1e-5;
  const size=spans.reduce((sum,c)=>sum+c.size,0);
  const at=(target:number)=>{
    for(const s of spans){
      if(target<=s.size)return s.at(target/s.size);
      target-=s.size;
    }
    return end;
  };
  return {size,start,end,closed,at};
}
