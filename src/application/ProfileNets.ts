import type {CadPoint2 as P,CadSketch} from '../contracts/sketch';
import type {CadSketchEntityId as Id} from '../contracts/ids';
import {patternCurveCopies} from './PatternCurveControls';
import {validateSketchCurves} from '../contracts/sketchCurves';
import type {CadProfileLoop,CadProfileSegment} from './SketchProfile';
import {exactCurve,type ExactCurve} from './ExactSketchCurve';
import {matchesCurve} from './SampledControlGeometry';

type Chain={ids:Id[];net:ExactCurve};
export type ProfileEdge=CadProfileSegment|{kind:'spline';entityId:Id;from:P;to:P;net:ExactCurve};

export function profileNets(s:Readonly<CadSketch>){
  validateSketchCurves(s);
  const owners=new Map<Id,Chain>();
  const entities=new Map(s.entities.map(e=>[e.id,e]));
  function add(chain:Chain){
    for(const id of chain.ids)owners.set(id,chain);
  }
  const copies=[...patternCurveCopies(s).values()].flat();
  for(const c of [...s.curves??[],...copies]){
    if(!c.exact||c.outputs.every(id=>entities.get(id)?.data.construction))continue;
    if(!matchesCurve(s,c,entities)||c.outputs.some(id=>entities.get(id)?.data.construction))
      throw Error('Кривая расходится с решением эскиза. Проверьте связи и управляющие точки.');
    add({ids:c.outputs,net:exactCurve(c)});
  }
  return owners;
}

function reversed(n:ExactCurve):ExactCurve{
  return {...n,poles:[...n.poles].reverse(),weights:n.weights?.slice().reverse(),
    knots:n.knots.map(t=>1-t).reverse(),multiplicities:[...n.multiplicities].reverse()};
}

/** Traversal may begin partway through a spline. Keep the original segments
 * for sketch references but hand the kernel only complete ordered curves. */
export function profileEdges(loop:CadProfileLoop,owners:ReturnType<typeof profileNets>){
  const seg=loop.segments;
  if(!seg.some(e=>owners.has(e.entityId)))return;
  const start=seg.findIndex((e,i)=>{
    const chain=owners.get(e.entityId);
    if(!chain)return true;
    const next=seg[(i+1)%seg.length].entityId;
    return chain.ids[0]===e.entityId&&chain.ids[1]===next||
      chain.ids.at(-1)===e.entityId&&chain.ids.at(-2)===next;
  });
  const result:ProfileEdge[]=[];
  if(start<0)throw Error('Нарушена последовательность участков кривой.');
  const ordered=[...seg.slice(start),...seg.slice(0,start)];
  for(let i=0;i<ordered.length;){
    const e=ordered[i],chain=owners.get(e.entityId);
    if(!chain){result.push(e);i++;continue;}
    const reverse=chain.ids[0]!==e.entityId;
    const ids=reverse?[...chain.ids].reverse():chain.ids;
    if(!ids.every((id,j)=>ordered[i+j]?.entityId===id))throw Error('Контур обрывается внутри кривой.');
    i+=ids.length;
    result.push({kind:'spline',entityId:chain.ids[0],from:e.from,to:ordered[i-1].to,
      net:reverse?reversed(chain.net):chain.net});
  }
  return result;
}
