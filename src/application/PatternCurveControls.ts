import type {CadSketchEntityId as Id} from '../contracts/ids';
import type {CadSketch,CadPoint2} from '../contracts/sketch';
import type {SketchCurve} from '../contracts/sketchCurves';
import {orderedPatterns,patternPlacements,type SketchPattern} from '../contracts/sketchPatterns';

/** Patterns own the copied IDs. Compute matching controls transiently and
 * persist them only when the pattern is detached from its source. */
export function patternCurveCopies(s:Readonly<CadSketch>){
  const copies=new Map<SketchPattern,SketchCurve[]>();
  if(!s.patterns?.length||!s.curves?.length)return copies;
  const owners=new Map<Id,SketchCurve>();
  const add=(c:SketchCurve)=>{for(const id of c.outputs)owners.set(id,c);};
  s.curves.forEach(add);
  for(const p of orderedPatterns(s)){
    const index=new Map(p.sources.map((id,i)=>[id,i]));
    const targets=new Set(p.sources.map(id=>owners.get(id)));
    const slots=patternPlacements(p),children:SketchCurve[]=[];
    for(const curve of targets){
      if(!curve||!curve.exact&&!curve.outputs.every(id=>index.has(id)))continue;
      if(!curve.outputs.every(id=>index.has(id)))throw Error('Для массива выберите кривую целиком.');
      for(let i=0;i<slots.length;i+=p.sources.length){
        const {map,angle}=slots[i];
        const outputs=curve.outputs.map(id=>p.copies[i+index.get(id)!]);
        const child:SketchCurve={...curve,points:curve.points.map(map),outputs};
        if(curve.tangents){
          const c=Math.cos(angle),s=Math.sin(angle);
          const direction=(p:CadPoint2|null):CadPoint2|null=>
            p&&[p[0]*c-p[1]*s,p[0]*s+p[1]*c];
          child.tangents=[direction(curve.tangents[0]),direction(curve.tangents[1])];
        }
        add(child);
        children.push(child);
      }
    }
    copies.set(p,children);
  }
  return copies;
}
