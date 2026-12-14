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
    for(const key of ['equations','repeats','patterns','layers'] as const){
      if(put[key])Object.assign(state,{[key]:structuredClone(put[key])});
      else if(remove[key])delete state[key];
    }
    h.cursor+=forward?1:-1;
  }
}