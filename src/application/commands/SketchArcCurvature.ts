import type { CadPartDocument, CadSketch, CadSketchEntity } from '../../contracts/document';
import { createCadId, type CadConstraintId } from '../../contracts/ids';
import type { CadPoint2 as P, CadConstraint, CadSketchArcEntity } from '../../contracts/sketch';
import { dist, polar, tau } from '../SketchShapeMath';

const end=({data:{center,radius,startAngle,endAngle}}:CadSketchArcEntity,p:P)=>
  dist(p,polar(center,radius,startAngle))<dist(p,polar(center,radius,endAngle))?'a':'b';

/** Equal signed curvature of two circular arcs at a common endpoint is
 * equivalent to a common centre. Coincidence makes the radii equal, so a
 * third constraint would be redundant. Keep both editable in PlaneGCS. */
export function joinArcCurvature(part:CadPartDocument,s:CadSketch,[x,y,...rest]:CadSketchEntity[],picks:P[]){
  if(x?.type!=='arc'||y?.type!=='arc'||rest.length||picks.length!==2||picks.some(p=>!p.every(Number.isFinite)))
    throw Error('Укажите соединяемые концы двух дуг');
  const i=end(x,picks[0]),j=end(y,picks[1]);
  if(i===j)throw Error('Нужны конец одной дуги и начало другой');
  if(x.data.endAngle-x.data.startAngle+y.data.endAngle-y.data.startAngle>tau+1e-6)
    throw Error('Дуги будут перекрываться');
  const prior=part.constraints.filter(c=>c.entityIds.includes(x.id)&&c.entityIds.includes(y.id));
  const add=(c:CadConstraint)=>{part.constraints.push(c);s.constraintIds.push(c.id);};
  if(!prior.some(c=>c.type==='concentric'))
    add({id:createCadId<CadConstraintId>('constraint'),type:'concentric',entityIds:[x.id,y.id]});
  const refs=[{entityId:x.id,point:i},{entityId:y.id,point:j}] as const;
  if(!prior.some(c=>c.type==='coincident'&&refs.every(r=>c.data.refs.some(t=>t.entityId===r.entityId&&t.point===r.point))))
    add({id:createCadId<CadConstraintId>('constraint'),type:'coincident',entityIds:[x.id,y.id],data:{refs:[...refs]}});
}
