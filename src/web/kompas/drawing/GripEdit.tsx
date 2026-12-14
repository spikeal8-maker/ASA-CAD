import { canonicalGeometry, distance, type DraftEntity, type Point } from '../../../contracts/drafting';
import { add, translated } from './geometry';

export function reshape(entity:DraftEntity,grip:number|undefined,shift:Point):DraftEntity {
  if(grip===undefined || grip===0&&['circle','ellipse','arc','polygon'].includes(entity.type))
    return {...entity,...translated(entity,shift)};
  const src=entity.points;
  const last=src.length-1;
  const closed=entity.type==='polyline'&&distance(src[0],src[last])<1e-6;
  const points=src.map((p,i)=>i===grip||closed&&(grip===0||grip===last)&&(i===0||i===last)?add(p,shift):p);
  return {...entity,...canonicalGeometry({...entity,points})};
}

export function Grips({entity,px}:{entity:DraftEntity;px:number}){
  return <g data-hit={entity.id} pointerEvents="all">
    {entity.points.map(([x,y],i)=>entity.links?.[i]?null:
      <rect key={i} data-grip={i} x={x-4*px} y={y-4*px} width={8*px} height={8*px}
        stroke="#00539a" strokeWidth={px} fill="#3494e3">
        <title>Перетащите точку {i+1}</title>
      </rect>)}
  </g>;
}
