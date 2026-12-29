import type {Item,Block} from '../../contracts/objects';
import {support} from './PlaneContact';
import type {CadRenderMesh} from '../../contracts/render';
import {round,dimensionsOf} from '../../contracts/primitive';
import {fitDetails} from '../../contracts/ShapeDetails';
import {identity,orientation,apply,project,plus,minus,times,dot,cross,unit,type V3,type Basis} from '../../contracts/spatial';
import {bounds,mid,reshape,type Measurements} from './arrange';

export type Sizing={base:V3;size:V3;center:V3;axes:Basis};
/** The field uses the active workplane. Pull its directions back through
 * a pending rotation to measure the actual solids before the kernel commits.
 * No mesh is copied and no axis-aligned box is rotated a second time. */
export function planeBounds(items:Item[],meshes:Map<string,CadRenderMesh>,axes:Basis,
  turn?:{rotation:Basis;center:V3}):Sizing{
  const min=(n:V3)=>{
    const v=turn?project(turn.rotation,n):n;
    const offset=turn?dot(turn.center,minus(n,v)):0;
    return Math.min(...items.map(c=>support(c,v,meshes)))+offset;
  };
  const lo=axes.map(min) as V3;
  const hi=axes.map(n=>-min(times(n,-1))) as V3;
  const size=minus(hi,lo);
  const middle=times(plus(lo,hi),.5);
  return {axes,size,center:apply(axes,middle),base:apply(axes,[middle[0],middle[1],lo[2]])};
}

/** Keep a separate local reference for placing the workplane on the object
 * and for attaching its bottom face to another solid with the magnet. */
export function sizing(chosen:Item[],exact:Measurements,meshes=new Map<string,CadRenderMesh>()):Sizing{
  const b=bounds(chosen,exact);
  const center:V3=[mid(b.x),mid(b.y),mid(b.z)];
  const one=chosen.length===1?chosen[0]:undefined;
  const p=one?.shape;
  if(one&&p?.deform){
    const dirs=p.deform.map(a=>apply(orientation(p),a));
    const x=unit(dirs[0]),z=unit(cross(x,dirs[1]));
    return {center,base:[p.x,p.y,one.z],axes:[x,cross(z,x),z],
      size:[p.width*Math.hypot(...dirs[0]),dimensionsOf(p)[1]*dot(dirs[1],cross(z,x)),dimensionsOf(p)[2]*dot(z,dirs[2])]};
  }
  if(p)return {center,base:[p.x,p.y,one.z],size:dimensionsOf(p),axes:orientation(p)};
  // The first solid supplies stable local axes across a rigid move, including
  // nested selections. Measure the resulting solids, not the tools of a cut.
  let seed=chosen.find(c=>!c.shape?.cut)??chosen[0];
  while(seed?.children)seed=seed.children.find(c=>!c.shape?.cut)??seed.children[0];
  if(seed?.shape){
    const local=planeBounds(chosen,meshes,orientation(seed.shape));
    if(local.size.every(v=>Number.isFinite(v)&&v>1e-8))return local;
  }
  return {center,base:[center[0],center[1],b.z[0]],axes:identity,
    size:[b.x[1]-b.x[0],b.y[1]-b.y[0],b.z[1]-b.z[0]]};
}
/** The properties card edits the generator before the field transform.
 * Preserve the opposite local edge, including any previous shear. */
export function resizeProfile(item:Block,i:number,value:number):Block{
  const p=item.shape,axes=orientation(p);
  // Wrapped width is arc length. A tangential translation would change the
  // cylinder's axis, breaking both the raised and the engraved contact.
  if(p.wrapRadius){
    const [width,length,height]=dimensionsOf(p).map((v,k)=>i===k?value:v);
    return {...item,shape:{...p,width,length,height}};
  }
  const source={...item,shape:{...p,deform:undefined}};
  const s=sizing([source],new Map()),size=dimensionsOf(p);
  size[i]=value;
  const out=stretching(s,4+i,size).resize(source) as Block;
  if(!p.deform)return out;
  const shift=minus([out.shape.x,out.shape.y,out.z],s.base);
  const [x,y,z]=plus(s.base,apply(axes,apply(p.deform,project(axes,shift))));
  return {...out,z,shape:{...out.shape,x,y,deform:p.deform}};
}
export const grips:V3[]=[[-1,-1,0],[1,-1,0],[1,1,0],[-1,1,0],[1,0,0],[0,1,0],[0,0,2],
  [0,0,0],[0,0,0],[0,0,0],[0,0,0],[-1,0,0],[0,-1,0]];
export function atGrip(s:Sizing,g:V3){
  return plus(s.base,apply(s.axes,g.map((n,i)=>n*s.size[i]/2) as V3));
}
export function stretching(s:Sizing,k:number,target:V3){
  const factors=target.map((n,i)=>n/s.size[i]) as V3;
  const uniform=factors.every(n=>Math.abs(n-factors[0])<=4*Number.EPSILON*Math.max(1,n));
  const [x,y]=grips[k];
  const fixed=k===7?plus(s.base,times(s.axes[2],s.size[2]/2)):atGrip(s,[-x,-y,0]);
  function vector(v:V3){
    return apply(s.axes,project(s.axes,v).map((n,i)=>n*factors[i]) as V3);
  }
  const move=(v:V3)=>plus(fixed,vector(minus(v,fixed)));
  const clean=(v:number)=>+v.toFixed(8);
  function resize(item:Item):Item{
    if(item.children){
      const pattern=item.pattern;
      if(pattern?.kind==='positions'&&pattern.route)
        throw Error('Для связанной траектории измените шаг или масштаб массива');
      if(pattern?.kind==='circular'&&factors.some(n=>Math.abs(n-factors[0])>1e-7))
        throw Error('Измените исходную фигуру кругового массива или снимите связь');
      return {...item,children:item.children.map(resize),...(pattern&&{pattern:pattern.kind==='linear'?
        {...pattern,step:vector(pattern.step)}:pattern.kind==='positions'?
        {...pattern,offsets:pattern.offsets.map(vector)}:{...pattern,origin:move(pattern.origin)}})};
    }
    const p=item.shape;
    // A proportional grip drag scales the generator like the Scale command,
    // even on a previously sheared solid. One-axis edits retain the mm value.
    if(uniform&&(p.radius||p.bevel))
      return reshape(item,{x:fixed[0],y:fixed[1],z:fixed[2]},factors[0]);
    const [x,y,z]=move([p.x,p.y,item.z]).map(clean);
    const lengths=dimensionsOf(p);
    // A stretch along the workplane can shear a tilted primitive. Rigid
    // axes stay orthonormal, the remaining map acts in primitive coordinates.
    const axes=orientation(p);
    const local=(p.deform??identity).map(v=>project(axes,vector(apply(axes,v)))) as Basis;
    const diagonal=local.every((v,i)=>v.every((n,j)=>i===j?n>0:Math.abs(n)<1e-9));
    if(p.wrapLink){
      if(!diagonal)throw Error('Измените ширину надписи в свойствах или снимите привязку перед наклонным растяжением');
      // The wall is solved again on commit. Keep the new dimensions in the
      // letter generator rather than in a transient affine deformation.
      const [width,length,height]=local.map((a,i)=>clean(lengths[i]*a[i]));
      return {...item,z,shape:{...p,x,y,width,length,height,wrapRadius:p.wrapRadius!*local[0][0]}};
    }
    if(!diagonal||p.wrapRadius)return {...item,z,shape:{...p,x,y,deform:local}};
    const [width,length,height]=local.map((axis,i)=>clean(lengths[i]*axis[i]));
    const wall=p.kind==='tube'||p.kind==='torus'?clean(p.wall*width/p.width):p.wall;
    const arch=p.kind==='arch'?{archRatio:p.archRatio??p.width/(2*p.height)}:{};
    return {...item,z,shape:fitDetails({...p,...(p.deform&&{deform:undefined}),...arch,width,length,height,wall,x,y,...(round(p.kind)&&{independent:true as const})})};
  }
  return {move,resize};
}
