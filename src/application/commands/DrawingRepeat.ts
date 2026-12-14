import {evaluateFeatures} from '../../contracts/drawingFeatures';
import {joinedProfile} from './DrawingJoins';
import {createCadId,type CadDraftId} from '../../contracts/ids';
import {resolveAnchor} from '../../contracts/drafting';
import type {DrawingState} from '../../contracts/drawingRules';
import {positions,evaluateRepeats,type RepeatAction,type RepeatFeature} from '../../contracts/drawingRepeats';

export function rebuild(state:DrawingState){
  evaluateFeatures(state,true);
  evaluateRepeats(state,true);
  const byId=new Map(state.entities.map(e=>[e.id,e]));
  for(const e of state.entities){
    e.links?.forEach((link,i)=>{if(link)e.points[i]=resolveAnchor(byId.get(link.id),link);});
  }
}

export function editRepeat(state:DrawingState,a:RepeatAction){
  const features=state.repeats??=[];
  let f:RepeatFeature;
  if(a.op==='repeat'){
    f={sources:[...a.sources],copies:[],layout:{...a.layout}};
    features.push(f);
  }else{
    const index=features.findIndex(t=>t.copies[0][0]===a.id);
    if(index<0)throw Error('Массив не найден');
    f=features[index];
    if(!a.layout){features.splice(index,1);return;}
    if(joinedProfile(state,f))throw Error('Шаг перемычек задаётся в дереве параметрами связанного профиля');
    if(f.layout.kind!==a.layout.kind)throw Error('Нельзя изменить тип массива');
  }
  const layout=a.layout!;
  const count=positions(layout,f.sources.length);
  const keep=new Set<CadDraftId>();
  const byId=new Map(state.entities.map(e=>[e.id,e]));
  const old=f.layout;
  const copies=Array.from({length:count-1},(_,k)=>{
    const i=k+1;
    // Keep references on the same row and column when the grid changes width.
    const index=old.kind==='grid'&&layout.kind==='grid'?
      (i%layout.nx<old.nx?Math.floor(i/layout.nx)*old.nx+i%layout.nx:-1):i;
    const row=f.copies[index-1];
    if(row){row.forEach(id=>keep.add(id));return row;}
    return f.sources.map(source=>{
      const original=byId.get(source);
      if(!original)throw Error('Не найден образец');
      const id=createCadId<CadDraftId>('draft');
      state.entities.push({...structuredClone(original),id});
      return id;
    });
  });
  const deleted=new Set(f.copies.flat().filter(id=>!keep.has(id)));
  state.entities=state.entities.filter(e=>!deleted.has(e.id));
  f.layout={...layout};f.copies=copies;
  rebuild(state);
}