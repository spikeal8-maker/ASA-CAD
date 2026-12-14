import {createCadId,type CadDraftId} from '../../contracts/ids';
import type {DrawingState} from '../../contracts/drawingRules';
import type {PathPlan} from '../../contracts/pathPlan';
import {geometry,profiles,type Feature,type FeatureAction} from '../../contracts/drawingFeatures';
import {solveControls} from './DrawingControls';
import type {CadSketchSolverAdapter} from '../../contracts/sketchSolver';
import {rebuild} from './DrawingRepeat';

function pathSlots(p:PathPlan){
  return p.steps.flatMap((s,i)=>s.radius||s.kind!=='arc'&&s.equal!==undefined?['r'+i,'s'+i]:['s'+i]);
}
// The segment keeps its identity when a tangent arc is inserted before it.
// Existing arrays/dimensions must still resolve every referenced output.
function adjustPath(s:DrawingState,f:Feature,p:PathPlan){
  if(f.plan.kind!=='path')throw Error('Нужен контур');
  const keys=pathSlots(f.plan),next=pathSlots(p);
  if(keys.join()===next.join())return;
  if(f.plan.steps.length!==p.steps.length||s.repeats?.some(r=>r.sources.some(id=>f.ids.includes(id))))
    throw Error('Сначала отделите массив или сохраните число участков образца');
  const old=new Map(keys.map((k,i)=>[k,f.ids[i]]));
  const style=s.entities.find(e=>e.id===f.ids[0])!;
  const ids=next.map(k=>{
    const existing=old.get(k);
    if(existing)return existing;
    const id=createCadId<CadDraftId>('draft');
    s.entities.push({type:'arc',points:[],style:style.style,...(style.layer?{layer:style.layer}:{}),id});
    return id;
  });
  const remove=new Set(f.ids.filter(id=>!ids.includes(id)));
  s.entities=s.entities.filter(e=>!remove.has(e.id));
  f.ids=ids;
}

export function editFeature(s:DrawingState,action:FeatureAction,solver?:CadSketchSolverAdapter){
  const features=s.features??=[];
  if(action.op==='modify'){
    const index=features.findIndex(f=>f.key===action.key);
    if(index<0)throw Error('Построение не найдено');
    if(!action.plan){features.splice(index,1);return [];}
    const f=features[index];
    if(f.plan.kind!==action.plan.kind)throw Error('Изменился тип построения');
    if(action.plan.kind==='path')adjustPath(s,f,action.plan);
    const previous=f.plan;
    f.plan=structuredClone(action.plan);
    if(f.plan.kind==='curve'&&previous.kind==='curve'){
      if(f.plan.mode!==previous.mode||f.plan.controls.length!==previous.controls.length)throw Error('Изменился тип кривой');
      if(!!previous.gap!==!!f.plan.gap){
        if(s.repeats?.some(r=>r.sources.some(id=>f.ids.includes(id))))throw Error('Сначала отделите массив от кривой');
        if(f.plan.gap){
          const id=createCadId<CadDraftId>('draft'),source=s.entities.find(e=>e.id===f.ids[0])!;
          s.entities.push({...source,id,points:[]});
          f.ids.push(id);
        }else{
          const remove=f.ids.pop();
          s.entities=s.entities.filter(e=>e.id!==remove);
        }
      }
      solveControls(features,solver,f.plan,previous);
    }
    if(action.name!==undefined)f.name=action.name;
    rebuild(s);
    return f.ids.slice();
  }
  const plan=structuredClone(action.plan);
  const byId=new Map(s.entities.map(e=>[e.id,e]));
  const source=plan.kind==='trim'?[plan.source]:plan.kind==='round'?plan.sides:[];
  for(const e of source){
    const old=byId.get(e.id);
    if(!old||old.type!==e.type||JSON.stringify(old.points)!==JSON.stringify(e.points))
      throw Error('Исходные объекты изменились');
  }
  const out=geometry(plan,byId,profiles(features,byId));
  const ids=out.map((g,i)=>{
    const old=source[i];
    const id=old?.id??createCadId<CadDraftId>('draft');
    const base=old??source[0];
    const e={...(old?.type===g.type?old:{}),...g,style:base?.style??action.style??g.style,id};
    const layer=base?base.layer:action.layer;
    if(layer)e.layer=layer;else delete e.layer;
    if(old)s.entities[s.entities.findIndex(x=>x.id===id)]=e;
    else s.entities.push(e);
    return id;
  });
  if(plan.kind==='trim'&&ids.length===2){
    if(s.repeats?.some(r=>r.sources.includes(ids[0])))
      throw Error('Сначала отделите массив от разделяемого объекта');
    for(const entity of s.entities)for(const link of entity.links??[]){
      if(link?.id!==ids[0])continue;
      if(link.role==='end'||link.role==='arcEnd')link.id=ids[1];
      if(link.role==='middle')throw Error('Разбиение изменит привязку к середине. Сначала снимите связанный размер.');
    }
  }
  features.push({key:createCadId<CadDraftId>('draft'),name:action.name,ids,plan});
  if(plan.kind==='curve')solveControls(features,solver);
  rebuild(s);
  return ids.slice();
}