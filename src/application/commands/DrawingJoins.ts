import type {DrawingState} from '../../contracts/drawingRules';
import type {RepeatFeature} from '../../contracts/drawingRepeats';
import {close} from '../../contracts/profilePattern';

// Match every span and its two neighbours. Equal pitch alone is ambiguous.
export function joinedProfile(state:DrawingState,f:RepeatFeature){
  const grid=f.layout;
  if(grid.kind!=='grid'||grid.ny!==1||f.sources.length!==1)return;
  const byId=new Map(state.entities.map(e=>[e.id,e]));
  const spans=[f.sources,...f.copies].map(row=>byId.get(row[0]));
  const found=state.patterns?.filter(p=>{
    if(p.rows.length!==spans.length+1||Math.abs(grid.x-p.pitch)>1e-6)return false;
    return spans.every((e,i)=>{
      const a=byId.get(p.rows[i].at(-1)!),b=byId.get(p.rows[i+1][0]);
      if(!a||!b||e?.type!=='line'||(a.layer??'Основной')!==(e.layer??'Основной')||
        (b.layer??'Основной')!==(e.layer??'Основной'))return false;
      const [u,v]=e.points,x=a.points[1],y=b.points[0];
      return close(u,x)&&close(v,y)||close(v,x)&&close(u,y);
    });
  });
  if(found&&found.length>1)throw Error('Неоднозначная связь перемычек');
  return found?.[0];
}