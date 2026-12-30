import type {V} from '../contracts/construction/geometry';
import {add,cross,dot,sub,scale} from '../contracts/construction/geometry';
import {shapeBounds,shapeVolume} from './ShapeAnalysis';

type Keep=(v:any)=>any;
export const xyz=(v:any):V=>[v.X(),v.Y(),v.Z()];

// Keep the side opposite to "out". The half-space is unbounded, so clipping
// is independent of model scale and the finite support face's UV parameters.
export function planeTrim(oc:any,shape:any,origin:V,normal:V,out:V,keep:Keep){
  const n=scale(normal,Math.sign(dot(normal,out)));
  const p=keep(new oc.gp_Pnt_3(...origin)),d=keep(new oc.gp_Dir_4(...n));
  const plane=keep(new oc.gp_Pln_3(p,d));
  const face=keep(keep(new oc.BRepBuilderAPI_MakeFace_3(plane)).Face());
  const inside=keep(new oc.gp_Pnt_3(...sub(origin,n)));
  const tool=keep(keep(new oc.BRepPrimAPI_MakeHalfSpace_1(face,inside)).Solid());
  const progress=keep(new oc.Message_ProgressRange_1());
  const op=keep(new oc.BRepAlgoAPI_Common_3(shape,tool,progress));
  if(!op.IsDone())throw Error('Не удалось ограничить тело плоскостью.');
  return op.Shape();
}

export function replaceInclined(oc:any,body:any,face:any,axis:V,origin:V,normal:V,keep:Keep,count:(s:any)=>number){
  const k=dot(normal,axis);
  if(Math.abs(k)<1e-6)throw Error('Опорная грань перпендикулярна заменяемой.');
  const b=shapeBounds(oc,face);
  const reach=[b.minX,b.maxX].flatMap(x=>[b.minY,b.maxY].flatMap(y=>
    [b.minZ,b.maxZ].map(z=>dot(normal,sub(origin,[x,y,z]))/k)));
  return replaceBy(oc,body,face,axis,reach,(s,out)=>planeTrim(oc,s,origin,normal,out,keep),keep,count);
}

// Extend to the near sheet of a cylindrical support. Require complete
// coverage in radial projection to avoid cutting away an uncovered portion.
export function replaceCylinder(oc:any,body:any,face:any,axis:V,origin:V,cyl:any,keep:Keep,count:(s:any)=>number){
  const c=xyz(keep(cyl.Location())),k=xyz(keep(keep(cyl.Axis()).Direction())),r=cyl.Radius();
  if(Math.abs(dot(k,axis))>1e-7)throw Error('Ось цилиндра должна быть параллельна заменяемой плоскости.');
  const h=dot(sub(origin,c),axis),side=Math.sign(h);
  if(Math.abs(h)<1e-6)throw Error('Плоскость проходит через ось. Укажите однозначную сторону цилиндра.');
  const b=shapeBounds(oc,face),v=cross(k,axis);
  const corners=[b.minX,b.maxX].flatMap(x=>[b.minY,b.maxY].flatMap(y=>
    [b.minZ,b.maxZ].map(z=>sub([x,y,z],c))));
  const along=corners.map(p=>dot(p,k)),radial=corners.map(p=>dot(p,v));
  const a=Math.min(...along)-1,len=Math.max(...along)-a+1;
  const lo=Math.min(...radial),hi=Math.max(...radial);
  if(lo< -r-1e-6||hi>r+1e-6)throw Error('Цилиндр не перекрывает заменяемую грань по ширине.');
  const reach=[lo,hi,Math.min(hi,Math.max(lo,0))].map(x=>side*Math.sqrt(Math.max(0,r*r-x*x))-h);
  const pos=keep(new oc.gp_Pnt_3(...add(c,scale(k,a))));
  const ax=keep(new oc.gp_Ax2_3(pos,keep(new oc.gp_Dir_4(...k))));
  const tool=keep(keep(new oc.BRepPrimAPI_MakeCylinder_3(ax,r,len)).Shape());
  const progress=keep(new oc.Message_ProgressRange_1());
  return replaceBy(oc,body,face,axis,reach,(s,out)=>{
    const op=keep(side*dot(axis,out)>0?new oc.BRepAlgoAPI_Common_3(s,tool,progress):
      new oc.BRepAlgoAPI_Cut_3(s,tool,progress));
    if(!op.IsDone())throw Error('Не удалось продолжить грань по цилиндру.');
    return op.Shape();
  },keep,count);
}

function replaceBy(oc:any,body:any,face:any,axis:V,reach:number[],trim:(shape:any,out:V)=>any,keep:Keep,count:(s:any)=>number){
  const progress=keep(new oc.Message_ProgressRange_1());
  const fail=()=>{throw Error('Опорная поверхность выходит за границы соседних стенок.');};
  let next=body;
  // A tilted limit can cross the middle of the selected face. Trim both
  // signed sweeps independently so a wedge can be added and removed.
  for(const sign of [-1,1]){
    const distance=Math.max(...reach.map(v=>sign*v));
    if(distance<1e-7)continue;
    const out=scale(axis,sign);
    const vector=keep(new oc.gp_Vec_4(...scale(out,distance+.01)));
    const maker=keep(new oc.BRepPrimAPI_MakePrism_1(face,vector,true,true));
    if(!maker.IsDone())fail();
    const tool=keep(trim(keep(maker.Shape()),out));
    const delta=shapeVolume(oc,tool,true);
    if(!(delta>1e-8))continue;
    const op=keep(sign>0?new oc.BRepAlgoAPI_Fuse_3(next,tool,progress):new oc.BRepAlgoAPI_Cut_3(next,tool,progress));
    if(!op.IsDone())fail();
    op.SimplifyResult(true,true,1e-8);
    const before=shapeVolume(oc,next,true);
    next=keep(op.Shape());
    if(next.IsNull()||count(next)!==count(body)||!keep(new oc.BRepCheck_Analyzer(next,true,false)).IsValid_2())fail();
    const after=shapeVolume(oc,next,true);
    if(!(after>1e-8)||Math.abs(sign*(after-before)-delta)>1e-6*Math.max(1,delta))fail();
  }
  if(next===body)fail();
  return next.Oriented(next.Orientation_1());
}
