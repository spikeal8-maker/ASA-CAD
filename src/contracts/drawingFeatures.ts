import type {CadDraftId} from './ids';
import {angle,distance,polar,resolveAnchor,validateGeometry,type DraftEntity as E,type DraftGeometry as G,type Point} from './drafting';
import {corner,vertices} from './curveBase';
import {linkedCurve} from './curveClip';
import {type CurvePlan} from './curvePlan';
import {buildPath,type PathPlan} from './pathPlan';
import {trimShape,type TrimPlan} from './trimPlan';
import {generated} from './drawingRepeats';
import type {DrawingState} from './drawingRules';

export type RoundPlan={kind:'round';sides:E[];point:Point;radius:number;all?:boolean};
export type Plan=CurvePlan|PathPlan|RoundPlan|TrimPlan;
export type Feature={key:CadDraftId;name:string;ids:CadDraftId[];plan:Plan};
export type FeatureAction={op:'build';name:string;plan:Plan;style?:G['style'];layer?:string}|
  {op:'modify';key:CadDraftId;plan?:Plan;name?:string};
export function roundShape(s:RoundPlan):G[]{
  const [e,f]=s.sides,r=s.radius;
  if(!Number.isFinite(r)||r<=0)throw Error('Радиус должен быть положительным');
  if(!s.all){
    const shapes=corner(e,f,s.point,r,true);
    if(f){
      // corner() walks into the vertex on one side and away on the other.
      // Keep original start/end roles for all external references.
      if(distance(shapes[0].points[0],e.points[1])<1e-6)shapes[0].points.reverse();
      if(distance(shapes[1].points[1],f.points[0])<1e-6)shapes[1].points.reverse();
    }
    return shapes;
  }
  if(e.type!=='rectangle')throw Error('Нужен прямоугольник');
  const v=vertices(e).slice(0,4);
  const ccw=(v[2][0]-v[0][0])*(v[2][1]-v[0][1])>0;
  return v.flatMap((o,i):G[]=>{
    const a=v[(i+3)%4],b=v[(i+1)%4];
    if(distance(b,o)<=2*r)throw Error('Радиус должен быть меньше половины меньшей стороны');
    const x=polar(o,r,angle(o,a)),y=polar(o,r,angle(o,b));
    const center:Point=[x[0]+y[0]-o[0],x[1]+y[1]-o[1]];
    return [{type:'arc',points:ccw?[center,x,y]:[center,y,x],style:e.style},
      {type:'line',points:[y,polar(b,r,angle(b,o))],style:e.style}];
  });
}
export function geometry(s:Plan,byId:Map<CadDraftId,E>){
  switch(s.kind){
    case 'round':return roundShape(s);
    case 'trim':return trimShape(s,byId);
    case 'curve':return [linkedCurve(s,byId)];
    case 'path':return buildPath(s,s.anchor?resolveAnchor(byId.get(s.anchor.id),s.anchor):undefined);
    default:throw Error('Неизвестный шаг построения');
  }
}
export const outputs=(s:DrawingState)=>new Set(s.features?.flatMap(f=>f.ids));
export function evaluateFeatures(s:DrawingState,update=false){
  if(!s.features?.length)return;
  const byId=new Map(s.entities.map(e=>[e.id,e]));
  const later=outputs(s),used=generated(s);
  for(const p of s.patterns??[])for(const id of p.rows.flat())used.add(id);
  for(const r of s.equations?.rules??[])for(const id of r.ids)if(later.has(id))
    throw Error('Размеры этого объекта меняются в ƒx → Построения. Для свободной правки отделите геометрию.');
  const keys=new Set<CadDraftId>();
  for(const f of s.features){
    const p=f.plan;
    if(!f.key||keys.has(f.key)||typeof f.name!=='string'||!f.name.trim()||f.name.length>100)
      throw Error('Проверьте имя и ключ операции');
    keys.add(f.key);
    const refs=p.kind==='path'?[p.anchor]:p.kind==='trim'?[p.left,p.right]:
      p.kind==='curve'?[p.clip,...[p.entry,p.exit].map(id=>id?{id}:undefined)]:[];
    for(const ref of refs)if(ref&&(later.has(ref.id)||used.has(ref.id)||!byId.has(ref.id)))
      throw Error('Нет однозначной опоры. Выберите независимый объект или более раннее построение.');
    const result=geometry(p,byId);
    if(f.ids.length!==result.length)throw Error('Изменилось число участков контура');
    result.forEach((g,i)=>{
      const id=f.ids[i],target=byId.get(id);
      if(!later.delete(id)||used.has(id)||!target||target.type!==g.type)
        throw Error('Нарушена связь построения. Для свободной правки отделите геометрию в ƒx.');
      validateGeometry(g);
      if(update)target.points=g.points;
      else if(target.points.length!==g.points.length||g.points.some((p,k)=>distance(target.points[k],p)>1e-6))
        throw Error('Геометрия не соответствует построению. Используйте ƒx → Построения.');
    });
  }
}