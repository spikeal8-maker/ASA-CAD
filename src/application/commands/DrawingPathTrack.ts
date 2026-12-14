import type {DrawingState,DrawingTrack,Revision} from '../../contracts/drawingRules';
import {geometry} from '../../contracts/drawingFeatures';
import type {Step} from '../../contracts/pathPlan';

export function describe(s:Step){
  const n=(v:number)=>String(+v.toFixed(5)).replace('.',',');
  const radius=s.equal===undefined?'R'+n(s.kind==='arc'?s.u:s.radius):'R как у '+(s.equal+1);
  if(s.kind==='arc')return 'Дуга '+radius+' · '+n(s.v)+'°'+(s.heading===undefined?' по касательной':'');
  const text=s.kind==='line'?n(s.u)+' мм · '+n(s.v)+'°':s.kind==='close'?'Замкнуть':
    s.kind==='delta'?'Δ '+n(s.u)+' × '+n(s.v):s.kind.toUpperCase()+' '+n(s.u);
  return text+(s.radius||s.equal!==undefined?' · '+radius:'');
}

// A contour is one undo transaction, but every input side has its own persistent
// history position. Only the entering line can be shortened by the next fillet.
export function recordPath(s:DrawingState,steps:DrawingTrack['steps']){
  const feature=s.features!.at(-1)!,p=feature.plan;
  if(p.kind!=='path')throw Error('Нет размерного контура');
  const byId=new Map(s.entities.map(e=>[e.id,e]));
  const offset=s.entities.length-feature.ids.length;
  let previous:Revision['items'][number]|undefined;
  let count=0;
  for(const [i,step] of p.steps.entries()){
    const plan={...p,steps:p.steps.slice(0,i+1)};
    const shapes=geometry(plan,byId);
    const fillet=shapes.length>count+1;
    const start=fillet?count-1:count;
    const ids=feature.ids.slice(count,shapes.length);
    const items=shapes.slice(start).map((g,j)=>{
      const index=start+j;
      return {index:offset+index,entity:{...byId.get(feature.ids[index])!,points:g.points}};
    });
    const after:Revision=i===0?{items,features:[...s.features!.slice(0,-1),{...feature,plan,ids}]}:
      {items,append:{key:feature.key,ids,step}};
    const before:Revision={items:fillet?[previous!]:[]};
    if(!i&&s.features!.length>1)before.features=s.features!.slice(0,-1);
    steps.push(structuredClone({label:feature.name+' · '+(i+1)+' · '+describe(step),before,after}));
    previous=items.at(-1);
    count=shapes.length;
  }
}
export function replayPath(s:DrawingState,remove:Revision,put:Revision){
  const a=put.append??remove.append;
  if(!a)return;
  const f=s.features?.find(t=>t.key===a.key);
  if(!f||f.plan.kind!=='path'||a.ids.length<1||a.ids.length>2)throw Error('Нарушена история контура');
  if(put.append){
    f.plan.steps.push(structuredClone(a.step));f.ids.push(...a.ids);
  }else{
    if(f.plan.steps.length<=1||f.ids.slice(-a.ids.length).some((id,i)=>id!==a.ids[i]))
      throw Error('Участки контура не совпадают');
    f.plan.steps.pop();f.ids.splice(-a.ids.length);
  }
}