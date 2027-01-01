import type { ChangeInput } from '../contracts/sketchChanges';
import type { CadPoint2 as P, CadSketchEntity as Entity, CadSketchLineEntity } from '../contracts/sketch';
import { angleDelta, angleTol, curveFromEntity, dedupeSorted, pointOnLine, type EndpointUse } from './SketchCurveGeometry';
import { detectOverlap, supportIntersections } from './SketchCurveIntersections';
import { cross, dist, dot, eps, left, length, line, minus, plus, tau, unit, type Edge } from './SketchShapeMath';

export type PlannedChange = {
  updated:Entity[]; added:Edge[];
  fitPoints?:P[];
  endpoints?:Array<{a:EndpointUse;b:EndpointUse}>;
};

export function splitCurve(source:Entity, entities:readonly Entity[]): PlannedChange {
  const shape=curveFromEntity(source);
  if (!shape) throw new Error('Вырожденная кривая');
  const hits:number[]=[];
  for(const other of entities) {
    if (other.id===source.id) continue;
    const curve=curveFromEntity(other);
    if (!curve) continue;
    if (detectOverlap(shape,curve)) throw new Error('Наложение кривых не даёт однозначного разрыва');
    for(const hit of supportIntersections(shape,curve)) {
      hits.push(shape.kind==='arc'?angleDelta(shape.start,hit.targetParam):hit.targetParam);
    }
  }
  const max=shape.kind==='line'?1:shape.kind==='circle'?tau:shape.sweep;
  const tol=shape.kind==='line'?eps/shape.len:angleTol(shape.radius);
  const hitsSorted=dedupeSorted(hits,tol);
  const limits=shape.kind==='circle'?hitsSorted:[0,...hitsSorted.filter(t=>t>tol && t<max-tol),max];
  if(shape.kind==='circle'&&limits.length){
    if (limits.length>1 && limits[0]+tau-limits.at(-1)!<=tol) limits.pop();
    limits.push(limits[0]+tau);
  }
  if(limits.length<3) throw new Error('Нет пересечений для разрыва');
  if(limits.length>257) throw new Error('Слишком много пересечений');
  const segments=limits.slice(1).map((end,i):Edge=>{
    if (shape.kind==='line' && source.type==='line')
      return {type:'line',data:{...source.data,from:pointOnLine(shape,limits[i]),to:pointOnLine(shape,end)}};
    if(shape.kind==='line') throw new Error('Неверный тип кривой');
    const base=shape.kind==='arc'?shape.start:0;
    const startAngle=(base+limits[i]+tau)%tau;
    return {type:'arc',data:{center:shape.center,radius:shape.radius,startAngle,endAngle:startAngle+end-limits[i]}};
  });
  return {updated:[{id:source.id,...segments[0]}],added:segments.slice(1),endpoints:[{a:'keep',b:'secondary'}]};
}

function arm(line: CadSketchLineEntity, hit:P, pick:P) {
  const {from,to}=line.data;
  const u=unit(from,to), side=dot(minus(pick,hit),u);
  const keepTo=Math.abs(side)<=eps ? dist(to,hit)>dist(from,hit) : side>0;
  const retained=keepTo?to:from, direction=unit(hit,retained);
  const trim=(d:number)=>{
    if (length(d,'Отступ')>=dist(retained,hit)-eps) throw new Error('Отступ больше доступной длины');
    const p=plus(hit,direction,d);
    return {
      point:p,
      updated:{...line,data:{...line.data,...(keepTo?{from:p}:{to:p})}},
      endpoints:keepTo?{a:'drop',b:'keep'} as const:{a:'keep',b:'drop'} as const,
    };
  };
  return {direction,trim};
}

export function chamfer(source:Entity[],{picks,values,mode}:ChangeInput):PlannedChange {
  const [a,b]=source;
  if (source.length!==2 || a.type!=='line' || b.type!=='line' || picks.length!==2)
    throw new Error('Выберите два отрезка');
  const u=unit(a.data.from,a.data.to), v=unit(b.data.from,b.data.to);
  const determinant=cross(u,v);
  if(Math.abs(determinant)<eps) throw new Error('Отрезки параллельны');
  const hit=plus(a.data.from,u,dot(minus(a.data.from,b.data.from),left(v))/determinant);
  const first=arm(a,hit,picks[0]),second=arm(b,hit,picks[1]);
  const x=first.trim(values.d);
  let d=mode==='sketch.chamfer2'?values.d2:values.d;
  if(mode==='sketch.chamferAngle') {
    const alpha=Math.acos(Math.max(-1,Math.min(1,dot(first.direction,second.direction))));
    const beta=values.angle*Math.PI/180;
    if (!(beta>0 && alpha+beta<Math.PI-eps)) throw new Error('Угол не образует фаску');
    d=values.d*Math.sin(beta)/Math.sin(alpha+beta);
  }
  const y=second.trim(d);
  return {updated:[x.updated,y.updated],added:[line(x.point,y.point)],endpoints:[x.endpoints,y.endpoints]};
}
