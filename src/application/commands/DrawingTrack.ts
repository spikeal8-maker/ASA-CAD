import {recordPath,replayPath,describe} from './DrawingPathTrack';
import {ruleNames,type DrawingState,type Revision} from '../../contracts/drawingRules';
import type {CadCommand} from '../../contracts/commands';

export type DraftCmd=CadCommand<'draft.create'|'draft.delete'|'draft.update'|'draft.batch'|'draft.layers'>;
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);

function changes(from:DrawingState,to:DrawingState):Revision{
  const byId=new Map(to.entities.map(e=>[e.id,e]));
  const items:Revision['items']=[];
  from.entities.forEach((entity,index)=>{
    if(!same(entity,byId.get(entity.id)))items.push({index,entity});
  });
  return {items,
    ...(from.features&&!same(from.features,to.features)?{features:from.features}:{}),
    ...(from.layers&&!same(from.layers,to.layers)?{layers:from.layers}:{}),
    ...(from.equations&&!same(from.equations,to.equations)?{equations:from.equations}:{}),
    ...(from.patterns&&!same(from.patterns,to.patterns)?{patterns:from.patterns}:{}),
    ...(from.repeats&&!same(from.repeats,to.repeats)?{repeats:from.repeats}:{})};
}
function label(cmd:DraftCmd,a:DrawingState,b:DrawingState){
  if(cmd.id==='draft.layers')return 'Слои · '+cmd.payload.layers.length;
  if(cmd.id==='draft.create')return 'Построение · '+b.entities.length;
  if(cmd.id==='draft.delete')return 'Удаление';
  if(cmd.id==='draft.update')return 'Изменение объекта';
  const p=cmd.payload;
  const section=p.add[0]?.sectionView;
  if(section)return (p.remove.length?'Перестроить сечение ':'Сечение ')+section.layout.letter+'–'+section.layout.letter;
  if(a.entities.some(e=>e.sectionView&&p.remove.includes(e.id)))return p.add.length?'Разрушить сечение':'Удалить сечение';
  if(p.param?.op==='build')return p.param.name;
  if(p.param?.op==='modify'&&p.param.plan?.kind==='curve'){
    const action=p.param,c=p.param.plan;
    const prev=a.features?.find(f=>f.key===action.key);
    if(prev?.plan.kind==='curve'){
      const old=prev.plan,name=action.name??prev.name;
      if(c.gap&&!old.gap)return 'Вырезать участок · '+name;
      if(!c.clip&&old.clip)return 'Восстановить кривую · '+name;
      if(!same([c.clip,c.secondClip],[old.clip,old.secondClip]))return 'Изменить усечение · '+name;
      if(!same(c.rules,old.rules))return 'Связи точек · '+name+' · '+(c.rules?.length??0);
    }
  }
  if(p.param?.op==='modify'&&p.param.plan?.kind==='path'){
    const action=p.param;
    const prev=a.features?.find(f=>f.key===action.key)?.plan;
    const plan=p.param.plan;
    if(prev?.kind==='path'){
      const i=plan.steps.findIndex((s,k)=>!same(s,prev.steps[k]));
      if(i>=0)return (action.name??'Контур')+' · Изменить '+(i+1)+' · '+describe(plan.steps[i]);
    }
  }
  if(p.param?.op==='modify')return p.param.plan?'Перестроение · '+(p.param.name??p.param.plan.kind):'Отделение геометрии';
  if(p.profile)return p.profile.op==='resize'?'Перестроение массива':'Связь массива';
  if(p.param?.op==='repeat')return p.param.layout.kind==='polar'?'Круговой массив':'Массив по сетке';
  if(p.param?.op==='revise')return p.param.layout?'Параметры массива':'Разрыв связи массива';
  if(p.param?.op==='solve'){
    const old=a.equations?.rules??[],current=p.param.rules;
    if(current.length<old.length)return 'Снятие ограничения';
    const edits=current.filter((r,i)=>!same(r,old[i]));
    if(edits.length===1){
      const r=edits[0];
      const refs=r.ids.map(id=>'№'+(b.entities.findIndex(e=>e.id===id)+1)).join(' / ');
      return (r.off?'Отключено · ':'')+ruleNames[r.kind]+' '+refs+(r.value?' = '+r.value+(r.kind==='angle'?'°':' мм'):'');
    }
    return 'Ограничения · '+current.filter(r=>!r.off).length;
  }
  if(p.copySources)return 'Массив · '+p.add.length+' копий';
  return p.remove.length?'Изменение контура':'Группа · '+(b.entities.length-a.entities.length);
}

export function record(before:DrawingState,after:DrawingState,cmd:DraftCmd){
  const prev=after.track;
  const steps=prev?.steps.slice(0,prev.cursor)??[];
  if(cmd.id==='draft.batch'&&cmd.payload.param?.op==='build'&&cmd.payload.param.plan.kind==='path'){
    recordPath(after,steps);
    after.track={cursor:steps.length,steps};
    return;
  }
  const old=changes(before,after),next=changes(after,before);
  if(!old.items.length&&!next.items.length&&same(old,next))return;
  steps.push({label:label(cmd,before,after),before:structuredClone(old),after:structuredClone(next)});
  after.track={cursor:steps.length,steps};
}

export function replay(state:DrawingState,index:number){
  const h=state.track;
  if(!h||!Number.isInteger(index)||index<0||index>h.steps.length)throw Error('Нет такого шага построения');
  while(h.cursor!==index){
    const forward=index>h.cursor;
    const s=h.steps[forward?h.cursor:h.cursor-1];
    const [remove,put]=forward?[s.before,s.after]:[s.after,s.before];
    if(remove.items.some(t=>state.entities[t.index]?.id!==t.entity.id))throw Error('Нарушена последовательность построения');
    const ids=new Set(remove.items.map(item=>item.entity.id));
    const list=state.entities.filter(e=>!ids.has(e.id));
    for(const {index,entity} of put.items){
      if(!Number.isInteger(index)||index<0||index>list.length)throw Error('Повреждён шаг истории');
      list.splice(index,0,structuredClone(entity));
    }
    state.entities=list;
    for(const key of ['equations','repeats','patterns','layers','features'] as const){
      if(put[key])Object.assign(state,{[key]:structuredClone(put[key])});
      else if(remove[key])delete state[key];
    }
    replayPath(state,remove,put);
    h.cursor+=forward?1:-1;
  }
}