import {joinedProfile} from './DrawingJoins';
import type {CadDrawingSheet} from '../../contracts/document';
import {resolveAnchor,validateGeometry,type Point} from '../../contracts/drafting';
import {checkPatterns,close,instances,minus,step,type PatternAction,type ProfilePattern} from '../../contracts/profilePattern';
import {patternFor} from '../../contracts/profileRecognition';
import type {CadDraftId} from '../../contracts/ids';

export function bindGrid(sheet:CadDrawingSheet,source:CadDraftId[],ids:CadDraftId[]){
  const byId=new Map(sheet.entities.map(e=>[e.id,e]));
  const n=ids.length/source.length;
  const rows=[source.map(id=>byId.get(id)!),...Array.from({length:n},(_,i)=>source.map((_,k)=>byId.get(ids[k*n+i])!))];
  const pattern=patternFor(rows,rows[1][0].points[0][0]-rows[0][0].points[0][0]);
  editPattern(sheet,{op:'bind',pattern});
}

export function editPattern(sheet:CadDrawingSheet,action:PatternAction){
  const all=sheet.patterns??[];
  if(action.op==='bind'){
    const patterns=[...all,structuredClone(action.pattern)];
    checkPatterns(sheet.entities,patterns);
    sheet.patterns=patterns;
    return;
  }
  const old=all.find(p=>p.rows[0][0]===action.id);
  if(!old)throw Error('Массив не найден');
  if(action.op==='detach'){
    sheet.patterns=all.filter(p=>p!==old);
    return;
  }
  const next={...old,height:action.height,pitch:action.pitch};
  if(next.pitch*old.pitch<=0)throw Error('Сохраните направление шага');
  const patterns=all.map(p=>p===old?next:p);
  const spans=sheet.repeats?.filter(f=>joinedProfile(sheet,f)===old)??[];
  sheet.entities=rebuild(sheet,next,patterns);
  for(const f of spans)if(f.layout.kind==='grid')f.layout.x=next.pitch;
  sheet.patterns=patterns;
}

function rebuild(sheet:CadDrawingSheet,next:ProfilePattern,patterns:ProfilePattern[]){
  const list=structuredClone(sheet.entities);
  const byId=new Map(list.map(e=>[e.id,e]));
  const moving=new Map<CadDraftId,Point>();
  const joins:{id:CadDraftId;index:number;from:Point;to:Point;attached:boolean}[]=[];
  for(const row of next.rows){
    for(const [id,index] of [[row[0],0],[row.at(-1)!,1]] as const){
      const from=byId.get(id)!.points[index];
      joins.push({id,index,from,to:from,attached:false});
    }
  }
  for(const {id,points} of instances(next)){
    const entity=byId.get(id)!;
    for(const j of joins)if(j.id===id)j.to=points[j.index];
    moving.set(id,minus(points[0],entity.points[0]));
    entity.points=points;
  }
  // Stretch joining runs, keeping the far end of each boundary stationary.
  for(const e of list){
    if(moving.has(e.id)||e.type!=='line'&&e.type!=='arc')continue;
    const updated=e.points.map((q,i)=>{
      if(e.type==='arc'&&i===0)return q;
      const matches=joins.filter(j=>close(j.from,q)&&(byId.get(j.id)!.layer??'Основной')===(e.layer??'Основной'));
      if(matches.length>1||matches[0]?.attached)throw Error('Неоднозначное соединение массива');
      if(matches[0])matches[0].attached=true;
      return matches[0]?.to??q;
    });
    if(updated.every((p,i)=>close(p,e.points[i])))continue;
    const [a,b]=e.points;
    if(e.type!=='line'||Math.abs(a[1]-b[1])>1e-6||(updated[1][0]-updated[0][0])*(b[0]-a[0])<=0)
      throw Error('Шаг нарушает соединение с соседним участком');
    e.points=updated;
  }
  for(const e of list){
    if(e.source&&moving.has(e.source))e.points=[step(e.points[0],moving.get(e.source)!,1)];
    e.links?.forEach((ref,k)=>{if(ref)e.points[k]=resolveAnchor(byId.get(ref.id),ref);});
    validateGeometry(e);
  }
  checkPatterns(list,patterns);
  return list;
}