import type { ChangeInput } from '../contracts/sketchChanges';
import type { CadPoint2 as P, CadSketchEntity as Entity, CadSketchLineEntity as Line } from '../contracts/sketch';
import type { PlannedChange } from './SketchChangeParts';
import { sampleShape } from './SketchSampledCurves';
import { cross, dist, dot, eps, length, mid, minus, plus, unit, type Edge } from './SketchShapeMath';

function guide(from:P,to:P,role:string):Edge{
  length(dist(from,to),'Длина выносной линии');
  return {type:'line',data:{from,to,construction:true,role}};
}

export function marker(src:Entity[],{mode,values}:ChangeInput):PlannedChange{
  const [a,b]=src;
  const extension=length(values.over,'Выход линии');
  const role=mode==='sketch.axisMark'?'auto-axis':'virtual-corner';
  const added:Edge[]=[];
  if(mode==='sketch.axisMark'&&src.length===1&&a.type!=='line'){
    const r=(a.type==='circle'?a.data.diameter/2:a.data.radius)+extension;
    const c=a.data.center;
    for(const dir of [[1,0],[0,1]] as const)added.push(guide(plus(c,dir,-r),plus(c,dir,r),role));
    return {added,updated:[]};
  }
  if(src.length!==2||a.type!=='line'||b.type!=='line')
    throw Error(mode==='sketch.axisMark'?'Укажите окружность, дугу или два параллельных отрезка':'Нужны два отрезка');
  const p=a.data.from,q=b.data.from;
  const u=unit(p,a.data.to),v=unit(q,b.data.to);
  const det=cross(u,v);
  if(mode==='sketch.axisMark'){
    if(Math.abs(det)>eps||Math.abs(cross(u,minus(q,p)))<eps)throw Error('Нужны разные параллельные прямые');
    const base=mid(p,q);
    const offsets=[p,a.data.to,q,b.data.to].map(x=>dot(minus(x,base),u));
    added.push(guide(plus(base,u,Math.min(...offsets)-extension),plus(base,u,Math.max(...offsets)+extension),role));
  }else{
    if(Math.abs(det)<eps)throw Error('Продолжения отрезков параллельны');
    const hit=plus(p,u,cross(minus(q,p),v)/det);
    for(const {data:{from,to}} of [a,b]){
      const near=dist(hit,from)<dist(hit,to)?from:to;
      const outside=dot(minus(hit,from),minus(hit,to))>eps;
      const start=outside?near:plus(hit,unit(from,to),-extension);
      added.push(guide(start,hit,role),guide(hit,plus(hit,unit(start,hit),extension),role));
    }
  }
  return {added,updated:[]};
}

export function stretch(src:Entity[],{anchor:o,values:v,vertices}:ChangeInput):PlannedChange{
  if(vertices){
    const valid=(p:P)=>Array.isArray(p)&&p.length===2&&p.every(x=>Number.isFinite(x)&&Math.abs(x)<=1e6);
    if(!Array.isArray(vertices)||!vertices.length||vertices.length>2048||vertices.some(v=>!v||!valid(v.from)||!valid(v.to)))
      throw Error('Проверьте координаты вершин профиля');
    const used=new Set<number>();
    const move=(p:P)=>{
      const i=vertices.findIndex(v=>dist(v.from,p)<=eps);
      if(i<0)return p;
      used.add(i);
      return [...vertices[i].to] as [number,number];
    };
    const updated=src.map(e=>{
      if(e.type!=='line'||e.data.construction)throw Error('Для этой правки выберите отрезки профиля');
      const from=move(e.data.from),to=move(e.data.to);
      length(dist(from,to),'Длина после деформации');
      return {...e,data:{...e.data,from,to}};
    });
    if(used.size!==vertices.length)throw Error('Вершины изменились. Откройте эскиз заново.');
    return {added:[],updated};
  }
  const w=length(v.w,'Ширина')/2,h=length(v.h,'Высота')/2;
  length(Math.hypot(v.x,v.y),'Сдвиг');
  let moved=0;
  const move=(p:P):P=>{
    const [x,y]=minus(p,o);
    if(Math.abs(x)>w+eps||Math.abs(y)>h+eps)return p;
    moved++;
    return plus(p,[v.x,v.y]);
  };
  const updated=src.map(e=>{
    if(e.type!=='line')throw Error('Выберите только отрезки для деформации');
    const from=move(e.data.from),to=move(e.data.to);
    length(dist(from,to),'Длина после деформации');
    return {...e,data:{...e.data,from,to}};
  });
  if(!moved)throw Error('В рамке нет вершин выбранных отрезков');
  return {updated,added:[]};
}

/** Walk an unbranched path in either direction, preserving every fit vertex.
 * Reuse the original ids on the leading chords; no source is superimposed. */
export function toSpline(src:Entity[],input:ChangeInput):PlannedChange{
  const lines=src.filter((e):e is Line=>e.type==='line'&&!e.data.construction);
  if(lines.length!==src.length||lines.length<2||lines.length>48)
    throw Error('Выберите открытую ломаную из 2–48 отрезков');
  const points=[lines[0].data.from,lines[0].data.to];
  const rest=lines.slice(1);
  while(rest.length){
    const attach=(p:P)=>rest.findIndex(l=>Math.min(dist(l.data.from,p),dist(l.data.to,p))<eps);
    const end=attach(points.at(-1)!);
    const i=end<0?attach(points[0]):end;
    if(i<0)throw Error('Выберите одну непрерывную ломаную');
    const [{data:{from,to}}]=rest.splice(i,1);
    const adjacent=end<0?points[0]:points.at(-1)!;
    const next=dist(adjacent,from)<eps?to:from;
    if(points.some(p=>dist(p,next)<eps))throw Error('Выберите открытую ломаную');
    if(end<0)points.unshift(next);else points.push(next);
  }
  const edges=sampleShape({mode:'sketch.spline',points,segments:input.values.segments,sketchId:input.sketchId});
  if(edges.length<2*src.length)throw Error('Увеличьте число отрезков до '+2*src.length);
  return {updated:lines.map(({id},i)=>({id,...edges[i]})),added:edges.slice(lines.length),fitPoints:points};
}
