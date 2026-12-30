import type {CadPartDocument,CadSketch} from '../contracts/document';
import {validateHoleModifier} from '../contracts/holeModifier';
import {analyzePrismProfiles} from './SketchProfile';

export function boreProfiles(sketch?:Readonly<CadSketch>){
  const analysis=sketch&&analyzePrismProfiles(sketch);
  if(!analysis?.ok||!analysis.profiles.length||analysis.profiles.some(p=>!p.outer.circle||p.holes.length))return;
  return analysis.profiles.map(p=>p.outer.circle!);
}

/** Each entry is coaxial with its own hole. Validate every diameter and
 * the complete footprint, including the wider mouths on adjacent holes. */
export function holeEntries(part:CadPartDocument,sketch:CadSketch|undefined,hole:unknown,depth?:number){
  const circles=boreProfiles(sketch);
  if(!circles||!sketch)throw Error('Для каждого отверстия требуется не менее одного круглого контура без внутренних островков.');
  const drivers=part.dimensions.filter(d=>d.driving&&sketch.dimensionIds.includes(d.id)&&
    (d.type==='diameter'||d.type==='radius'));
  const holes=circles.map(({entityId,radius})=>{
    const d=drivers.find(d=>d.entityIds[0]===entityId);
    return validateHoleModifier(hole,d?d.value*(d.type==='radius'?2:1):2*radius,depth);
  });
  const result=holes[0];
  for(let i=0;i<circles.length;i++)for(let j=0;j<i;j++){
    const [x,y]=circles[i].center,[u,v]=circles[j].center;
    if(Math.hypot(x-u,y-v)<=result.diameter+1e-7)
      throw Error('Входные кромки отверстий пересекаются. Уменьшите диаметр или увеличьте расстояние.');
  }
  return result;
}
