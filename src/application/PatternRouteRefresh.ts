import {validateRoutes} from '../contracts/patternSources';
import {routeOffsets} from '../contracts/patternRoute';
import type {Span} from '../contracts/patternMetric';
import type {CadPartDocument} from '../contracts/document';
import {objectsOf,excludedOf} from '../contracts/objects';
import {objectsFeature} from './commands/ObjectsFeature';
import type {CadSketchSolverAdapter} from '../contracts/sketchSolver';

export async function refreshRoutes(part:CadPartDocument,solver?:CadSketchSolverAdapter){
  const active=objectsOf(part);
  if(!active)return;
  const excluded=excludedOf(part);
  const items=[...active,...excluded];
  const routes=items.flatMap(item=>item.children&&item.pattern?.kind==='positions'&&item.pattern.route?[item.pattern.route]:[]);
  if(!routes.length)return;
  validateRoutes(part,true);
  const ids=new Set(routes.flatMap(r=>r.pieces.map(p=>p.sketchId)));
  const solve=part.sketches.filter(s=>ids.has(s.id)&&(s.constraintIds.length||s.dimensionIds.length));
  if(solve.length)await solver?.init();
  const sketches=part.sketches.map(s=>{
    if(!solve.includes(s))return s;
    const result=solver?.solve(part,s.id);
    if(!result?.converged||!result.ok)throw Error('Не удалось решить эскиз траектории «'+s.name+'»');
    return {...s,entities:result.entities};
  });
  const cache=new Map<string,Span[]>();
  let changed=false;
  const refreshed=items.map(item=>{
    if(!item.children||item.pattern?.kind!=='positions'||!item.pattern.route)return item;
    const p=item.pattern;
    const offsets=routeOffsets({sketches,constructions:part.constructions,stableReferences:part.stableReferences},
      p.route!,p.count,p.spacing,cache);
    if(offsets.every((v,i)=>v.every((x,j)=>Math.abs(x-p.offsets[i][j])<1e-8)))return item;
    changed=true;
    return {...item,pattern:{...p,offsets}};
  });
  if(changed)objectsFeature(part,{id:'feature.objects',payload:{
    objects:refreshed.slice(0,active.length),excluded:refreshed.slice(active.length),
  }});
}
