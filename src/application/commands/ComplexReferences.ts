import type { CadPartDocument, CadStableReference } from '../../contracts/document';
import type { CadSketchId } from '../../contracts/ids';
import type { CadSketchSolverAdapter } from '../../contracts/sketchSolver';
import { axisOK, cross, dot, minus, plus, times, vectorOK, type V3 } from '../../contracts/spatial';
import { bore, failed, usedReferences } from './StockBoundary';
import { prismBoundaries, type Signature } from './PrismBoundaries';

type Locator=CadStableReference['locator'];
const epsilon=1e-5;
const close=(a:number,b:number)=>Math.abs(a-b)<epsilon+Math.abs(b)*1e-8;
const position=(s:Signature)=>s.kind==='edge'?s.mid:s.centroid;
const pivot=(l:Locator)=>(l.kind==='edge'?l.mid:l.centroid) as V3;

function aligned(l:Locator,s:Signature){
  const axis=l.axis as V3;
  return l.kind===s.kind&&axisOK(axis)&&vectorOK(pivot(l))&&Math.hypot(...cross(axis,s.axis))<1e-7&&
    (s.kind==='edge'?l.curve===s.curve:l.surf===s.surf&&(s.surf!=='plane'||dot(axis,s.axis)>0));
}

function exact(l:Locator,s:Signature){
  if(!aligned(l,s)||Math.hypot(...minus(pivot(l),position(s)))>epsilon)return false;
  if(s.radius!==undefined&&!close(Number(l.radius),s.radius))return false;
  return s.kind==='edge'?close(Number(l.length),s.length):close(Number(l.area),s.area);
}

function signatures(part:CadPartDocument,id:CadSketchId,solver?:CadSketchSolverAdapter){
  const sketch=part.sketches.find(s=>s.id===id)!;
  if(!solver){
    if(sketch.dimensionIds.length||sketch.constraintIds.length)throw Error('Для перестроения профиля нужен решатель эскиза.');
    return prismBoundaries(sketch,part.features[0].parameters);
  }
  const solved=solver.solve(part,id);
  if(!solved.ok||!solved.converged)throw Error(solved.diagnostics[0]?.message??'Эскиз не сошёлся');
  return prismBoundaries({...sketch,entities:solved.entities},part.features[0].parameters);
}

/** Rebind only the first analytic prism and its surviving boundaries. Resolve
 * the OLD signature exactly, follow the sketch entity and check uniqueness
 * again on the newly solved profile before committing to the command. */
export function rebindComplex(part:CadPartDocument,next:CadPartDocument,id:CadSketchId,solver?:CadSketchSolverAdapter){
  const old=signatures(part,id,solver),updated=signatures(next,id,solver);
  if(old.size!==updated.size||[...old.keys()].some(k=>!updated.has(k)))throw Error(failed);
  const eligible=new Set<string>();
  for(const f of part.features.slice(1)){
    if(!['fillet','chamfer','cut-extrude'].includes(f.type))break;
    eligible.add(f.id);
  }
  const used=usedReferences(part);
  next.stableReferences=part.stableReferences.map(ref=>{
    if(!used.has(ref.id))return ref;
    const direct=ref.ownerFeatureId===part.features[0].id;
    if(!direct&&!eligible.has(ref.ownerFeatureId??''))return ref;
    const l=ref.locator;
    const hits=[...old].filter(([,s])=>exact(l,s));
    if(!hits.length&&!direct){
      // The centre of a later through hole is set by its own sketch. Only
      // the axial coordinate of its rim follows a changing stock end.
      if(bore(part,ref)){
        for(const [key,s] of old){
          if(!key.startsWith('cap')||Math.hypot(...cross(l.axis as V3,s.axis))>=1e-7||
            Math.abs(dot(minus(pivot(l),position(s)),s.axis))>=epsilon)continue;
          const shift=dot(minus(position(updated.get(key)!),position(s)),s.axis);
          const locator={...l,mid:plus(pivot(l),times(s.axis,shift))};
          if([...updated.values()].some(other=>exact(locator,other)))throw Error(failed);
          return {...ref,locator};
        }
      }
      // An earlier blend or cut can trim the end face and change its area.
      // Its supporting plane and outward normal must still agree exactly.
      for(const [key,s] of old){
        if(!key.startsWith('cap')||!aligned(l,s))continue;
        if(Math.abs(dot(minus(pivot(l),position(s)),s.axis))<epsilon)hits.push([key,s]);
      }
      if(!hits.length)return ref;
    }
    if(hits.length!==1)throw Error(failed);
    const [key,source]=hits[0],target=updated.get(key)!;
    const axis=dot(l.axis as V3,source.axis)<0?times(target.axis,-1):target.axis;
    const locator={...l,...target,axis};
    for(const [other,s] of updated)if(other!==key&&exact(locator,s))throw Error(failed);
    if(!direct&&source.kind==='face'&&locator.kind==='face'){
      locator.centroid=plus(locator.centroid,minus(pivot(l),source.centroid));
      locator.area+=Number(l.area)-source.area;
      if(!(locator.area>0))throw Error(failed);
    }
    return {...ref,locator};
  });
}
