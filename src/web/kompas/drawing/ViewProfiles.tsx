import { useMemo, useState } from 'react';
import { interiorLoops, type DrawingLoop } from '../../../application/DrawingContours';
import { loopBox } from '../../../application/DrawingSolid';
import { viewDimensions, viewNames, type FaceView, type ProjectionSet } from '../../../application/ProjectionSolid';
import { mm, size } from './ContourDiagram';

const roles:FaceView[]=['front','top','left'];
type Choices=Record<FaceView,number>;
const empty:Choices={front:-1,top:-1,left:-1};

/** Suggest only distinct views that share the appropriate dimension and
 * alignment. Explicit assignment always takes precedence. */
function suggest(loops:DrawingLoop[]){
  const boxes=loops.map(loopBox);
  const close=(a:number,b:number)=>Math.abs(a-b)<1e-5;
  for(const [front,b] of boxes.entries()){
    const top=boxes.findIndex(t=>close(t.x,b.x)&&close(t.width,b.width)&&t.y+t.height<b.y);
    const left=boxes.findIndex(l=>close(l.y,b.y)&&close(l.height,b.height)&&l.x>b.x+b.width);
    if(top>=0||left>=0)return {front,top,left};
  }
  return empty;
}

export function useViewProfiles(loops:DrawingLoop[],omit:DrawingLoop[],reset:()=>void,saved?:Choices){
  const [picked,pick]=useState<Choices>();
  const [role,focus]=useState<FaceView>('front');
  const choices=useMemo(()=>saved??picked??suggest(loops),[saved,picked,loops]);
  function assign(view:FaceView,index:number){
    const next={...choices,[view]:index};
    for(const k of roles)if(k!==view&&next[k]===index)next[k]=-1;
    pick(next);reset();
    focus(roles.find(k=>next[k]===-1)??view);
  }
  const profiles=useMemo(()=>{
    const views:ProjectionSet={},holes:DrawingLoop[]=[],conflicts=new Set<DrawingLoop>();
    const selected=new Map<DrawingLoop,string>();
    for(const k of roles){
      const outer=loops[choices[k]];
      if(!outer)continue;
      selected.set(outer,viewNames[k]);
      const inside=interiorLoops(loops,outer);
      inside.conflicts.forEach(c=>conflicts.add(c));
      holes.push(...inside.holes);
      views[k]={outer,holes:inside.holes.filter(l=>!omit.includes(l))};
    }
    let dimensions='',error='';
    try{
      const {x,y,z}=viewDimensions(views);
      dimensions=[x,y,z].map(mm).join(' × ')+' мм';
    }catch(e){error=(e as Error).message;}
    return {views,selected,holes:[...new Set(holes)],conflicts:[...conflicts],dimensions,error};
  },[loops,choices,omit]);
  const fields=<div className="kd-view-profiles">
    {roles.map(k=><label key={k} className={role===k?'current':''}>{viewNames[k]}
      <select disabled={!!saved} aria-label={'Вид '+viewNames[k].toLowerCase()} value={choices[k]} onFocus={()=>focus(k)}
        onChange={e=>assign(k,Number(e.target.value))}>
        <option value="-1">Не выбран</option>
        {loops.map((c,i)=><option key={i} value={i}>№ {i+1} · {size(c)} мм</option>)}
      </select>
    </label>)}
    <small>Выберите 2 или 3 силуэта. Вид слева располагается справа от главного. Глубина вырезов задаётся ниже.</small>
    {profiles.error&&<div className="notice">{profiles.error}</div>}
  </div>;
  return {...profiles,fields,pick:(l:DrawingLoop)=>assign(role,loops.indexOf(l)),clear:()=>pick(undefined)};
}
