import type {CadSketchEntityId as Id} from '../../contracts/ids';
import type {CadSketchEntity as Entity,CadPoint2} from '../../contracts/sketch';
import {nearestSketchEntity} from '../../application/SketchCurveGeometry';
import type {CurveSpans} from './CurveSpans';

type Chain={source:Entity;ids:Id[];path:string;mask?:Path2D};
export type CurvePicker=ReturnType<typeof curvePicker>;

/** Solver chords share one selection, including independent array instances.
 * Test the visible path itself. At high zoom a point on a conic or an
 * ellipse may be many pixels away from the nearest solver chord. */
export function curvePicker(choices:Entity[],spans?:CurveSpans){
  const entities=new Map(choices.map(e=>[e.id,e]));
  const chains=new Map<string,Chain>(),members=new Map<Id,Chain>();
  for(const [id,span] of spans??[]){
    const entity=entities.get(id as Id);
    if(!entity)continue;
    const chain=chains.get(span.owner)??{source:entity,ids:[] as Id[],path:''};
    chain.path+=span.path;
    chain.ids.push(entity.id);
    chains.set(span.owner,chain);members.set(entity.id,chain);
  }
  const ctx=chains.size&&typeof Path2D!=='undefined'?document.createElement('canvas').getContext('2d'):null;
  const lines=ctx?choices.filter(e=>!members.has(e.id)):choices;
  function nearest(point:CadPoint2,tolerance:number){
    let best=nearestSketchEntity(lines,point,tolerance);
    if(!ctx||!(tolerance>0)||best?.distance===0)return best;
    ctx.lineCap='round';
    for(const c of chains.values()){
      const path=c.mask??=new Path2D(c.path);
      const near=(r:number)=>{
        ctx.lineWidth=2*r;
        return ctx.isPointInStroke(path,point[0],-point[1]);
      };
      let low=0,high=best?.distance??tolerance;
      if(!near(high))continue;
      for(let i=0;i<8;i++){
        const mid=(low+high)/2;
        if(near(mid))high=mid;else low=mid;
      }
      if(!best||high<best.distance)best={entity:c.source,point,distance:high};
    }
    return best;
  }
  const ids=(id:Id)=>members.get(id)?.ids??[id];
  const count=(list:Id[])=>new Set(list.map(id=>members.get(id)?.source.id??id)).size;
  return {entities,members,ids,count,nearest};
}
