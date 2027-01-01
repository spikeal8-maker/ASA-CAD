import type {CadCommand} from '../../contracts/commands';
import type {CadPartDocument,CadSketch} from '../../contracts/document';
import {refreshSketchPatterns} from '../../contracts/sketchPatterns';
import type {CadSketchSolverAdapter} from '../../contracts/sketchSolver';
import {checkProfileEdit} from './ProfileNesting';
import {analyzePrismProfiles} from '../SketchProfile';

/** The solver moves sketch entities without overwriting their saved seeds.
 * Check actual loop ownership before publishing a change, including sketches
 * indirectly driven by a formula from a different operation. */
export function profileChecks(part:CadPartDocument,cmd:CadCommand){
  if(cmd.id==='feature.editParameter'){
    if(!Object.keys(cmd.payload.values??{}).some(k=>/^(profile|pattern|dimension)\./.test(k)))return [];
  }else if(cmd.id==='feature.extrude'||cmd.id==='feature.cutExtrude'){
    if(!cmd.payload.editId||!cmd.payload.profileValues)return [];
  }else if(cmd.id!=='part.dimension.setValue'&&cmd.id!=='feature.configure'&&cmd.id!=='feature.offsetFace')return [];
  // A suppressed operation keeps its sketch and can later be restored.
  const used=new Set(part.features.map(f=>f.parameters.sketchId));
  return part.sketches.filter(s=>used.has(s.id)&&s.entities.length>1&&(s.constraintIds.length||s.dimensionIds.length));
}

function solved(part:CadPartDocument,s:CadSketch,solver?:CadSketchSolverAdapter){
  if(!solver)throw Error('Для проверки вложенности контуров нужен решатель эскиза.');
  const result=solver.solve(part,s.id);
  if(!result.ok||!result.converged||result.diagnostics.some(x=>x.severity==='error'))
    throw Error('Проверьте ограничения и размеры эскиза «'+s.name+'».');
  return {...s,entities:result.entities};
}

export function checkSolvedProfiles(before:CadPartDocument,after:CadPartDocument,profiles:CadSketch[],solver?:CadSketchSolverAdapter){
  const values=new Map(before.dimensions.map(d=>[d.id,d.value]));
  const changed=new Set(after.dimensions.filter(d=>values.get(d.id)!==d.value).map(d=>d.id));
  const next=new Map(after.sketches.map(s=>[s.id,s]));
  for(const old of profiles){
    const s=next.get(old.id);
    if(!s)continue;
    const same=JSON.stringify(old.entities)===JSON.stringify(s.entities);
    if(same&&!s.dimensionIds.some(id=>changed.has(id)))continue;
    // A runtime without a sketch solver can still record scalar edits on a
    // single loop. Multiple loops need a solved comparison even if disabled.
    if(!solver&&same&&!old.patterns?.length&&!s.patterns?.length){
      const shape=analyzePrismProfiles(old);
      if(shape.ok&&shape.profiles.length===1&&!shape.profiles[0].holes.length)continue;
    }
    const source=solved(before,old,solver);
    refreshSketchPatterns(source);
    checkProfileEdit(source,solved(after,s,solver));
  }
}
