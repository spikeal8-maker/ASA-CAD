import {accept} from './extraTools';
import {angle,distance,isRound,canHatch,type Point,type DraftEntity} from '../../../contracts/drafting';
import {isLinear,tau,dot,delta} from './geometry';
import type {DraftController} from './useDraftCommands';

// Distances in model units. Overlapping touch strokes must not make the last
// added curve win when the pointer lies closer to a different segment.
export function curveDistance(e:DraftEntity,p:Point){
  const [a,b,c]=e.points;
  if(isLinear(e)){
    const v=delta(a,b);
    const t=Math.max(0,Math.min(1,dot(delta(a,p),v)/dot(v,v)));
    return distance(p,[a[0]+v[0]*t,a[1]+v[1]*t]);
  }
  if(e.type==='arc'&&(angle(a,p)-angle(a,b)+tau)%tau>(angle(a,c)-angle(a,b)+tau)%tau)
    return Math.min(distance(b,p),distance(c,p));
  return Math.abs(distance(a,p)-distance(a,b));
}

/** At a crossing, prefer the visible curve accepted by the active command. */
export function pickTarget(c:DraftController,node:SVGElement,x:number,y:number){
  const lookup=(el:Element)=>{
    const id=el.closest('[data-hit]')?.getAttribute('data-hit');
    return id?c.list.find(t=>t.id===id):undefined;
  };
  const top=lookup(node);
  if(c.mode==='trim'&&top?.type==='polyline'&&c.features.some(f=>f.plan.kind==='curve'&&f.ids.includes(top.id)))return top;
  // The wide invisible hit stroke of a dimension may cover the actual
  // outline of a hole. Keep the dimension's text and grips selectable.
  const underDimension=c.mode==='select'&&top&&['linear','diameter','radius','angular'].includes(top.type)
    &&!node.closest('text,[data-grip]');
  if(underDimension||['divide','split','trim','extend'].includes(c.mode)){
    const matrix=node.ownerSVGElement?.querySelector<SVGGElement>('[data-model]')?.getScreenCTM();
    if(matrix){
      const p=new DOMPoint(x,y).matrixTransform(matrix.inverse());
      let best=underDimension ? 2/Math.hypot(matrix.a,matrix.b) : Infinity,nearest:DraftEntity|undefined;
      for(const el of document.elementsFromPoint(x,y)){
        if(!el.closest('.kd-hits'))continue;
        const e=lookup(el);
        if(!e||underDimension&&!isRound(e)||!isLinear(e)&&!isRound(e)||c.mode==='split'&&e.type==='circle')continue;
        const d=curveDistance(e,[p.x,p.y]);
        if(d<best){best=d;nearest=e;}
      }
      if(nearest)return nearest;
    }
  }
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
