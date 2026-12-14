import {accept} from './extraTools';
import {isRound,canHatch} from '../../../contracts/drafting';
import {isLinear} from './geometry';
import type {DraftController} from './useDraftCommands';

/** At a crossing, prefer the visible curve accepted by the active command. */
export function pickTarget(c:DraftController,node:SVGElement,x:number,y:number){
  const lookup=(el:Element)=>{
    const id=el.closest('[data-hit]')?.getAttribute('data-hit');
    return id?c.list.find(t=>t.id===id):undefined;
  };
  const top=lookup(node);
  const accepts=c.extra&&c.targetStep?(g:typeof c.list[number])=>accept(c.extra!,c.points.length,g)&&!c.refs.some(ref=>ref.id===g.id):c.radial||c.mode==='centerMark'?isRound:c.mode==='hatch'?canHatch:
    c.mode==='tangentLine'?(g:typeof c.list[number])=>g.type==='circle':
    ['trim','extend'].includes(c.mode)?(g:typeof c.list[number])=>isLinear(g)||isRound(g):
    ['parallelLine','normalLine','parallel','perpendicular','equal','horizontal','vertical'].includes(c.mode)?isLinear:null;
  if(!accepts||top&&accepts(top))return top;
  for(const el of document.elementsFromPoint(x,y)){
    if(!el.closest('.kd-hits'))continue;
    const e=lookup(el);
    if(e&&accepts(e))return e;
  }
  return top;
}
