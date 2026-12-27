import {recordPath,replayPath,describe} from './DrawingPathTrack';
import {ruleNames,type DrawingState,type Revision} from '../../contracts/drawingRules';
import type {CadCommand} from '../../contracts/commands';
import type {CadDrawingDocument} from '../../contracts/document';
import type {DraftDocument} from '../../contracts/drafting';
import {createCadId,type CadDraftId,type CadSheetId} from '../../contracts/ids';

export type DraftCmd=CadCommand<'draft.create'|'draft.delete'|'draft.update'|'draft.batch'|'draft.layers'>;
// JSONB may reorder object keys, including the reference records within a
// step. Keep array order and JSON's normal omission of undefined properties.
const ordered=(v:unknown)=>JSON.stringify(v,(_,o)=>o&&typeof o==='object'&&!Array.isArray(o)
  ?Object.fromEntries(Object.keys(o).sort().map(k=>[k,o[k]])):o);
const same=(a:unknown,b:unknown)=>a===b||!!a&&!!b&&(JSON.stringify(a)===JSON.stringify(b)||ordered(a)===ordered(b));

function changes(from:DrawingState,to:DrawingState,moved?:Set<CadDraftId>):Revision{
  const byId=new Map(to.entities.map(e=>[e.id,e]));
  const items:Revision['items']=[];
  from.entities.forEach((entity,index)=>{
    if(moved?.has(entity.id)||!same(entity,byId.get(entity.id)))items.push({index,entity});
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

const refs=({linkedDocuments,modelReferences}:CadDrawingDocument)=>({linkedDocuments,modelReferences});

/** Rebuilding can reorder surviving edges as well as insert/remove entities.
 * Capture relative moves on both sides without duplicating all the unchanged
 * annotations that merely shift together. No render mesh enters the track. */
export function recordModelViews(before:CadDrawingDocument,after:CadDrawingDocument,owner:CadSheetId){
  const patches=after.sheets.flatMap(sheet=>{
    const prev=before.sheets.find(s=>s.id===sheet.id)!;
    const order=new Map(sheet.entities.map((e,i)=>[e.id,i]));
    const moved=new Set<CadDraftId>();
    let high=-1;
    for(const {id} of prev.entities){
      const i=order.get(id);
      if(i===undefined)continue;
      if(i<high)moved.add(id);
      else high=i;
    }
    const a=changes(prev,sheet,moved),b=changes(sheet,prev,moved);
    if(sheet.id===owner&&!same(refs(before),refs(after))){
      a.references=refs(before);
      b.references=refs(after);
    }
    return !a.items.length&&!b.items.length&&same(a,b)?[]:[{sheet,a,b}];
  });
  if(!patches.length)return;
  const rebuild={id:createCadId<CadDraftId>('views'),sheets:patches.map(p=>p.sheet.id)};
  for(const {sheet,a,b} of patches){
    const steps=sheet.track?.steps.slice(0,sheet.track.cursor)??[];
    steps.push(structuredClone({label:'Обновление видов и сечений',before:a,after:b,rebuild}));
    sheet.track={cursor:steps.length,steps};
  }
}

export function replay(state:DrawingState,index:number,doc:DraftDocument){
  const h=state.track;
  if(!h||!Number.isInteger(index)||index<0||index>h.steps.length)throw Error('Нет такого шага построения');
  while(h.cursor!==index){
    const forward=index>h.cursor;
    const s=h.steps[forward?h.cursor:h.cursor-1];
    if(!s.rebuild){applyStep(state,forward,doc);continue;}
    // One rebuild is one operation across existing sheets. Never discard an
    // independent edit on another sheet to force its cursor into position.
    const group=s.rebuild;
    if(doc.kind!=='drawing')throw Error('Для перестроения нужен чертёж');
    const pages=doc.sheets.filter(page=>group.sheets.includes(page.id));
    if(!pages.some(page=>page===state))throw Error('Повреждён шаг перестроения');
    for(const page of pages){
      const track=page.track;
      if(track?.steps[track.cursor-(forward?0:1)]?.rebuild?.id!==group.id)
        throw Error('Сначала вернитесь к шагу обновления видов на листе «'+page.name+'».');
    }
    for(const page of pages)applyStep(page,forward,doc);
  }
}

function applyStep(state:DrawingState,forward:boolean,doc:DraftDocument){
    const h=state.track!;
    const s=h.steps[forward?h.cursor:h.cursor-1];
    const [remove,put]=forward?[s.before,s.after]:[s.after,s.before];
    if(remove.references||put.references){
      if(!s.rebuild||doc.kind!=='drawing'||!put.references||!same(refs(doc),remove.references))
        throw Error('Связь с моделью изменилась. Шаг не применён.');
      doc.modelReferences=structuredClone(put.references.modelReferences);
      doc.linkedDocuments=structuredClone(put.references.linkedDocuments);
    }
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
