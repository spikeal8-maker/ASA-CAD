import type {CadDraftId} from './ids';
import {distance,type Point} from './drafting';
import type {CurvePlan} from './curvePlan';
import type {Feature} from './drawingFeatures';

export const controlKinds={
  fixed:'Зафиксировать',coincident:'Совпадение',smooth:'Плавный стык',horizontal:'Горизонтальность',vertical:'Вертикальность',
  length:'Расстояние',dx:'Размер по X',dy:'Размер по Y'
};
export type ControlRule={kind:keyof typeof controlKinds;a:number;b?:number;other?:CadDraftId;value?:number;lock?:Point};
export function joinEnd(p:CurvePlan,i:number){
  if(p.mode.startsWith('ellipse')||tangentPoint(p,i))return false;
  const start=i===0;
  if(!start&&i!==p.controls.length-1)return false;
  if(start?p.lo!==0:p.hi!==1)return false;
  return !!p.gap||![p.clip,p.secondClip].some(c=>c?.start===start);
}
export const sized=(kind:string)=>['length','dx','dy'].includes(kind);
export const tangentPoint=(p:CurvePlan,i:number)=>!!(p.entry&&i<2||p.exit&&i>=p.controls.length-2);
export type ControlNode={plan:CurvePlan;index:number;point:Point};
export type Relation={handles?:[ControlNode,ControlNode];a:ControlNode;b?:ControlNode;rule:ControlRule};

// Point indices refer to construction controls, never to tessellation samples.
export function network(features:Feature[]){
  const nodes=new Map<CadDraftId,ControlNode[]>();
  const relations:Relation[]=[];
  for(const {ids,plan} of features)if(plan.kind==='curve'){
    nodes.set(ids[0],plan.controls.map((point,index)=>({plan,index,point})));
  }
  function get(id:CadDraftId,index:number){
    const node=nodes.get(id)?.[index];
    if(!node||!Number.isInteger(index)||!node.point.every(Number.isFinite))
      throw Error('Связь указывает на недоступную контрольную точку');
    if(tangentPoint(node.plan,index))throw Error('Этой точкой управляет касание. Выберите другую точку или снимите касание.');
    return node;
  }
  for(const {ids,plan} of features)if(plan.kind==='curve'){
    if(plan.rules!==undefined&&!Array.isArray(plan.rules))throw Error('Проверьте связи кривой');
    for(const rule of plan.rules??[]){
      const {kind,value,lock,other}=rule;
      if(!Object.hasOwn(controlKinds,kind))throw Error('Неизвестная связь контрольных точек');
      const a=get(ids[0],rule.a);
      if(kind==='fixed'){
        if(!Array.isArray(lock)||lock.length!==2||!lock.every(Number.isFinite))throw Error('Нет положения фиксации точки');
        relations.push({a,rule});
      }else{
        const b=get(other??ids[0],rule.b!);
        if(a===b)throw Error('Выберите две разные контрольные точки');
        if(sized(kind)&&(!Number.isFinite(value)||value!<=0))throw Error('Укажите положительный размер между точками');
        if(kind==='smooth'){
          if(!joinEnd(plan,a.index)||!joinEnd(b.plan,b.index))throw Error('Для плавного стыка выберите два свободных конца без усечения.');
          const h=(id:CadDraftId,n:ControlNode)=>get(id,n.index===0?1:n.index-1);
          relations.push({a,b,rule,handles:[h(ids[0],a),h(other??ids[0],b)]});
        }else relations.push({a,b,rule});
      }
    }
  }
  return relations;
}
export function residual({a,b,rule:r,handles}:Relation){
  const u=a.point,v=b?.point??r.lock!;
  if(r.kind==='fixed'||r.kind==='coincident')return distance(u,v);
  if(handles){
    const [p,q]=handles.map(n=>n.point),m=distance(p,u),n=distance(q,v);
    if(Math.min(m,n)<1e-6)return Infinity;
    const turn=Math.hypot((p[0]-u[0])/m+(q[0]-v[0])/n,(p[1]-u[1])/m+(q[1]-v[1])/n);
    return Math.max(distance(u,v),turn);
  }
  const x=Math.abs(u[0]-v[0]),y=Math.abs(u[1]-v[1]);
  if(r.kind==='horizontal')return y;
  if(r.kind==='vertical')return x;
  return Math.abs((r.kind==='dx'?x:r.kind==='dy'?y:distance(u,v))-r.value!);
}
export function verifyControls(rules:Relation[]){
  for(const link of rules)if(!(residual(link)<=1e-6))
    throw Error('Конфликт связей контрольных точек. Проверьте фиксации и размеры.');
}
