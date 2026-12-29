import { changesSketch, type ChangeInput } from '../contracts/sketchChanges';
import type { CadPoint2 as P, CadSketchEntity as Entity } from '../contracts/sketch';
import { chamfer, splitCurve, type PlannedChange } from './SketchChangeParts';
import { arc, circle, dist, dot, eps, left, length, line, mid, minus, plus, polar, unit, type Edge } from './SketchShapeMath';
import { tangentArc } from './SketchShapeTangents';
import { marker, stretch, toSpline } from './SketchKompasEdits';

/** Symmetric G1 biarc. The two outside tangent segments have equal length d. */
function blend([x,y,...rest]:Entity[],picks:P[]):Edge[]{
  if(x?.type!=='line'||y?.type!=='line'||rest.length||picks.length!==2)
    throw Error('Укажите два конца отрезков');
  const [a,b]=[x,y].map(({data:{from,to}},i)=>{
    const [p,q]=dist(from,picks[i])<dist(to,picks[i])?[from,to]:[to,from];
    return {p,t:unit(q,p)};
  });
  const v=minus(b.p,a.p);
  const m=1+dot(a.t,b.t), k=dot(v,minus(a.t,b.t)), h=dot(v,v);
  const d=h/(k+Math.sqrt(Math.max(0,k*k+2*m*h)));
  length(d,'Участок сопряжения');
  const join=mid(plus(a.p,a.t,d),plus(b.p,b.t,d));
  return [a,b].map(({p,t},i)=>{
    const chord=minus(join,p);
    if(Math.abs(dot(left(t),chord))>eps)return tangentArc(i?y:x,p,join);
    if(dot(t,chord)<=eps)throw Error('Выберите обращённые друг к другу концы');
    return line(p,join);
  });
}

function transform(entity:Entity,map:(p:P)=>P,reverse=false):Edge {
  if(entity.type==='line')
    return {type:'line',data:{...entity.data,from:map(entity.data.from),to:map(entity.data.to)}};
  const center=map(entity.data.center);
  if(entity.type==='circle')return circle(center,dist(center,map(plus(entity.data.center,[1,0],entity.data.diameter/2))));
  const {center:o,radius:r,startAngle:a,endAngle:b}=entity.data;
  const p=map(polar(o,r,a)),q=map(polar(o,r,b));
  return reverse?arc(center,q,p):arc(center,p,q);
}

export function changeGeometry(input:ChangeInput,entities:readonly Entity[]):PlannedChange {
  const {mode,entityIds,values:v,anchor:o,copy}=input;
  if(!changesSketch(mode) || !entityIds.length || new Set(entityIds).size!==entityIds.length)
    throw new Error('Выберите объекты на эскизе');
  if(!o.every(Number.isFinite) || !Object.values(v).every(Number.isFinite) || input.picks.some(p=>!p.every(Number.isFinite)))
    throw new Error('Проверьте параметры');
  const src=entityIds.map(id=>{
    const entity=entities.find(e=>e.id===id);
    if(!entity)throw new Error('Выбранный объект изменился');
    return entity;
  });
  if(mode==='sketch.virtualCorner'||mode==='sketch.axisMark')return marker(src,input);
  if(mode==='sketch.stretch')return stretch(src,input);
  if(mode==='sketch.toSpline')return toSpline(src,input);
  if(mode==='sketch.blend')return {added:blend(src,input.picks),updated:[]};
  if(mode==='sketch.split'){
    if(src.length!==1)throw new Error('Выберите одну кривую для разрыва');
    return splitCurve(src[0],entities);
  }
  if(mode.startsWith('sketch.chamfer'))return chamfer(src,input);
  const added:Edge[]=[];
  const one=(map:(p:P)=>P):PlannedChange => copy
    ? {updated:[],added:src.map(e=>transform(e,map))}
    : {updated:src.map(e=>({...transform(e,map),id:e.id})),added:[]};
  const copies=(n:number)=>{
    if(!Number.isInteger(n) || n<2 || n>100 || (n-1)*src.length>512)
      throw new Error('Нужно от 2 до 100 позиций и не более 512 новых кривых');
  };
  if(mode==='sketch.rotate'){
    const theta=v.angle*Math.PI/180;
    if(!Number.isFinite(theta)||Math.abs(v.angle%360)<eps)throw Error('Задайте угол поворота');
    const u:P=[Math.cos(theta),Math.sin(theta)];
    return one(p=>{
      const [x,y]=minus(p,o);
      return plus(plus(o,u,x),left(u),y);
    });
  }
  if(mode==='sketch.scale'){
    if (Math.abs(length(v.scale,'Масштаб')-1)<eps) throw new Error('Масштаб совпадает с исходным');
    return one(p=>plus(o,minus(p,o),v.scale));
  }
  if(mode==='sketch.move'){
    length(Math.hypot(v.x,v.y),'Расстояние');
    return one(p=>plus(p,[v.x,v.y]));
  }
  if(mode==='sketch.mirror'){
    const axis=src.pop();
    if(axis?.type!=='line' || !src.length) throw new Error('Последним выберите отрезок оси');
    const n=left(unit(axis.data.from,axis.data.to));
    for(const e of src)added.push(transform(e,p=>plus(p,n,-2*dot(n,minus(p,axis.data.from))),true));
  }
  if(mode==='sketch.patternGrid'){
    const {cols,rows,dx,dy}=v;
    copies(rows*cols);
    if(![cols,rows].every(n=>Number.isInteger(n)&&n>=1) || (cols>1&&Math.abs(dx)<eps)||(rows>1&&Math.abs(dy)<eps))
      throw new Error('Проверьте количество и ненулевой шаг');
    for(let i=0;i<rows;i++)for(let j=0;j<cols;j++){
      if(i||j)for(const e of src)added.push(transform(e,p=>plus(p,[j*dx,i*dy])));
    }
  }
  if(mode==='sketch.patternCircle'){
    copies(v.count);
    if (!(Math.abs(v.angle)>eps && Math.abs(v.angle)<=360)) throw new Error('Размах должен быть до 360° включительно');
    const step=v.angle*Math.PI/180/(Math.abs(v.angle)===360?v.count:v.count-1);
    for(let i=1;i<v.count;i++) {
      const u:P=[Math.cos(i*step),Math.sin(i*step)];
      for(const e of src)added.push(transform(e,p=>{
        const [x,y]=minus(p,o);
        return plus(plus(o,u,x),left(u),y);
      }));
    }
  }
  return {added,updated:[]};
}
