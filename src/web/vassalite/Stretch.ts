import type {Item} from '../../contracts/objects';
import {round,dimensionsOf} from '../../contracts/primitive';
import {identity,orientation,apply,project,plus,minus,type V3,type Basis} from '../../contracts/spatial';
import {bounds,mid,type Measurements} from './arrange';

export type Sizing={base:V3;size:V3;center:V3;axes:Basis};
export function sizing(chosen:Item[],exact:Measurements):Sizing{
  const b=bounds(chosen,exact);
  const center:V3=[mid(b.x),mid(b.y),mid(b.z)];
  const one=chosen.length===1?chosen[0]:undefined;
  const p=one?.shape;
  if(p)return {center,base:[p.x,p.y,one.z],size:dimensionsOf(p),axes:orientation(p)};
  return {center,base:[center[0],center[1],b.z[0]],axes:identity,
    size:[b.x[1]-b.x[0],b.y[1]-b.y[0],b.z[1]-b.z[0]]};
}
export const grips:V3[]=[[-1,-1,0],[1,-1,0],[1,1,0],[-1,1,0],[1,0,0],[0,1,0],[0,0,2],
  [0,0,0],[0,0,0],[0,0,0],[0,0,0],[-1,0,0],[0,-1,0]];
export function atGrip(s:Sizing,g:V3){
  return plus(s.base,apply(s.axes,g.map((n,i)=>n*s.size[i]/2) as V3));
}
export function stretching(s:Sizing,k:number,target:V3){
  const factors=target.map((n,i)=>n/s.size[i]) as V3;
  const [x,y]=grips[k];
  const fixed=atGrip(s,[-x,-y,0]);
  function vector(v:V3){
    return apply(s.axes,project(s.axes,v).map((n,i)=>n*factors[i]) as V3);
  }
  const move=(v:V3)=>plus(fixed,vector(minus(v,fixed)));
  const clean=(v:number)=>+v.toFixed(8);
  function resize(item:Item):Item{
    if(item.children){
      const pattern=item.pattern;
      if(pattern?.kind==='circular'&&factors.some(n=>Math.abs(n-factors[0])>1e-7))
        throw Error('Измените исходную фигуру кругового массива или снимите связь');
      return {...item,children:item.children.map(resize),...(pattern&&{pattern:pattern.kind==='linear'?
        {...pattern,step:vector(pattern.step)}:{...pattern,origin:move(pattern.origin)}})};
    }
    const p=item.shape;
    const [x,y,z]=move([p.x,p.y,item.z]).map(clean);
    const lengths=dimensionsOf(p);
    const [width,length,height]=orientation(p).map((axis,i)=>{
      const v=vector(axis),scale=Math.hypot(...v);
      if(Math.hypot(...v.map((n,j)=>n-axis[j]*scale))>1e-6)
        throw Error('Размеры повёрнутых тел в группе меняйте по отдельности');
      return clean(lengths[i]*scale);
    });
    const wall=p.kind==='tube'||p.kind==='torus'?clean(p.wall*width/p.width):p.wall;
    const arch=p.kind==='arch'?{archRatio:p.archRatio??p.width/(2*p.height)}:{};
    return {...item,z,shape:{...p,...arch,width,length,height,wall,x,y,...(round(p.kind)&&{independent:true as const})}};
  }
  return {move,resize};
}
