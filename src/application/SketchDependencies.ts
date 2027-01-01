import {refreshFormulas} from './DimensionTable';
import {verifyHistoryConfigurations} from './HistoryConfigurations';
import {checkCurveOutputs} from './commands/CurveOutputs';
import type { CadCommand } from '../contracts/commands';
import { supportFrame,validateConstructions } from '../contracts/construction';
import type { CadPartDocument,CadStableReference } from '../contracts/document';
import type { CadFeatureId } from '../contracts/ids';
import { validateCadPartSemantics } from '../contracts/partSemantics';
import { validateProjectionLinks } from '../contracts/projectionLinks';
import type { CadRenderModel } from '../contracts/render';
import type { CadRuntimeAdapter, CadRuntimeRequest } from '../contracts/runtime';
import type { CadSketch } from '../contracts/sketch';
import { patternCopyIds, refreshSketchPatterns, validateSketchPatterns } from '../contracts/sketchPatterns';
import type { CadSketchSolverAdapter } from '../contracts/sketchSolver';
import { checkProjectionMembers } from './ProjectionIdentity';
import { refreshProjection } from './ProjectionRefresh';
import { linkFrame,refreshSpatial } from './SpatialRefresh';
import {objectsOf,excludedOf} from '../contracts/objects';
import {routesOf} from '../contracts/patternSources';
import {refreshRoutes} from './PatternRouteRefresh';

export function needsAssociations(p:CadPartDocument,c:CadCommand){
  if(c.id==='feature.history'&&c.payload.op==='rename')return false;
  // Even unlinked neighbours may share material. The final union alone
  // cannot reveal a change in each feature's contribution.
  if(c.id==='feature.history'&&(c.payload.op==='up'||c.payload.op==='down'))return true;
  return p.metadata.dimensionExpressions!==undefined||c.id==='part.dimension.setValue'&&c.payload.formulas!==undefined||
    !!routesOf(objectsOf(p)).length||!!routesOf(excludedOf(p)).length||
    c.id==='feature.objects'&&(!!c.payload.pathEdits||Array.isArray(c.payload.objects)&&!!routesOf(c.payload.objects).length||
      Array.isArray(c.payload.excluded)&&!!routesOf(c.payload.excluded).length)||
    p.sketches.some(s=>s.projections?.length||s.patterns?.length||s.curves?.length)||p.constructions?.some(o=>o.link)||
    c.id==='sketch.change'&&(!!c.payload.curve||c.payload.mode==='sketch.toSpline')||
    c.id==='sketch.shape'&&!!c.payload.projection||
    c.id==='feature.construction'&&(c.payload.op==='create'&&!!c.payload.link||c.payload.op==='edit'&&!!c.payload.item.link)||
    c.id==='sketch.change'&&c.payload.mode.startsWith('sketch.pattern');
}

const equal=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);

function protectOutputs(old:CadSketch,s:CadSketch,c:CadCommand){
  const next=new Map(s.entities.map(e=>[e.id,e]));
  const copies=patternCopyIds(old),linked=new Set(old.projections?.flatMap(p=>p.outputs));
  // The feature editor uses the same pattern command as the sketch editor.
  // Only a changed pattern definition may replace its generated members.
  const updated=c.id==='feature.editParameter'&&!equal(old.patterns,s.patterns);
  for(const e of old.entities){
    if(!copies.has(e.id)&&!linked.has(e.id)||equal(next.get(e.id),e))continue;
    if(linked.has(e.id))throw Error('Для изменения ребра разорвите связь проекции с моделью');
    if(!updated&&(c.id!=='sketch.change'||!c.payload.mode.startsWith('sketch.pattern')))
      throw Error('Измените исходную кривую или разорвите связь массива');
  }
}

function updatePatterns(part:CadPartDocument,s:CadSketch,solver?:CadSketchSolverAdapter){
  validateSketchPatterns(s,s.name,part);
  if(!s.patterns?.length)return;
  if(!s.constraintIds.length&&!s.dimensionIds.length){refreshSketchPatterns(s);return;}
  const result=solver?.solve(part,s.id);
  if(!result?.converged||!result.ok)throw Error('Не удалось решить ограничения массива в «'+s.name+'»');
  const solved={...s,entities:result.entities};
  refreshSketchPatterns(solved);
  const copies=patternCopyIds(s);
  const map=new Map(solved.entities.map(e=>[e.id,e]));
  s.entities=s.entities.map(e=>copies.has(e.id)?map.get(e.id)!:e);
}

// A construction locator is a snapshot. The kernel uses the live plane.
const reference=(p:CadPartDocument,r?:CadStableReference)=>
  r?.semanticRole==='construction-plane'?[r,supportFrame(p,r)]:r;
const support=(p:CadPartDocument,s?:CadSketch)=>[s?.support,reference(p,p.stableReferences.find(r=>r.id===s?.support))];

function inputs(p:CadPartDocument,owner:CadFeatureId){
  const features=p.features.slice(0,p.features.findIndex(f=>f.id===owner)+1);
  const drivers=new Set(features.flatMap(f=>Object.values(f.parameters)));
  const sketches=p.sketches.filter(s=>drivers.has(s.id));
  const refs=new Set([...features.flatMap(f=>f.inputReferences),...sketches.map(s=>s.support)]);
  const dims=new Set(sketches.flatMap(s=>s.dimensionIds)),rels=new Set(sketches.flatMap(s=>s.constraintIds));
  return [features,sketches,p.stableReferences.filter(r=>refs.has(r.id)).map(r=>reference(p,r)),p.dimensions.filter(d=>dims.has(d.id)),
    p.constraints.filter(d=>rels.has(d.id))];
}

export async function refreshDependencies(p:CadPartDocument,before:CadPartDocument,cmd:CadCommand,
  runtime:CadRuntimeAdapter & {readonly profileSolver?:CadSketchSolverAdapter},
  owner:CadRuntimeRequest,shared?:CadSketchSolverAdapter):Promise<void>{
  if(cmd.id!=='part.dimension.setValue'&&cmd.id!=='feature.editParameter')refreshFormulas(p,before.dimensions);
  validateProjectionLinks(p);
  const solver=runtime.profileSolver??shared;
  if(p.sketches.some(s=>(s.constraintIds.length||s.dimensionIds.length)&&
    (s.patterns?.length||s.projections?.length||p.constructions?.some(c=>c.link?.sketchId===s.id))))await solver?.init();
  const old=new Map(before.sketches.map(s=>[s.id,s]));
  const models=new Map<CadFeatureId,CadRenderModel>();
  const changed=new Map<CadFeatureId,boolean>();
  function dirty(id:CadFeatureId){
    if(!changed.has(id))changed.set(id,!equal(inputs(p,id),inputs(before,id)));
    return changed.get(id);
  }
  async function render(id:CadFeatureId){
    const cached=models.get(id);
    if(cached)return cached;
    if(!runtime.projectSource||!owner.isCurrent())throw Error('Не удаётся обновить источник проекции');
    const features=p.features.slice(0,p.features.findIndex(f=>f.id===id)+1);
    const model=await runtime.projectSource({...p,features},owner);
    models.set(id,model);
    return model;
  }
  for(const s of p.sketches){
    if(old.has(s.id))protectOutputs(old.get(s.id)!,s,cmd);
    updatePatterns(p,s,solver);
  }
  // An upstream projection can drive a pattern consumed by the next source.
  await refreshRoutes(p,solver);
  for(const f of p.features){
    const links=p.sketches.flatMap(s=>(s.projections??[]).filter(l=>l.owner===f.id).map(l=>({s,l})));
    if(!links.length)continue;
    const hasChanges=dirty(f.id);
    for(const {s,l} of links){
      const creating=!old.get(s.id)?.projections?.some(x=>x.id===l.id);
      const previous=old.get(s.id);
      const moved=!creating&&previous&&!equal(support(before,previous),support(p,s));
      if(!creating&&!hasChanges&&!moved)continue;
      const model=await render(f.id);
      const frame=linkFrame(p,s,model);
      const prior=previous&&moved&&!hasChanges&&l.mode!=='sketch.spun'?linkFrame(before,previous,model):undefined;
      if(!creating&&previous&&l.subset&&l.mesh){
        const section=l.mode==='sketch.include'||l.mode==='sketch.section';
        checkProjectionMembers(before,p,l.mesh,section?[prior??linkFrame(before,previous,model),frame]:undefined);
      }
      refreshProjection(s,l,model,frame,creating,prior);
      updatePatterns(p,s,solver);
      if((s.constraintIds.length||s.dimensionIds.length)&&!solver?.solve(p,s.id).converged)
        throw Error('После перестроения проекции нарушены ограничения в «'+s.name+'»');
    }
  }
  for(const c of p.constructions??[]){
    const a=c.link;
    if(!a)continue;
    const prev=before.constructions?.find(o=>o.id===c.id);
    if(prev?.link&&!equal(prev.values,c.values))throw Error('Перед изменением точек разорвите связь кривой');
    const sketch=p.sketches.find(s=>s.id===a.sketchId)!;
    const curveInputs=(part:CadPartDocument)=>[
      part.constructions?.find(o=>o.id===a.surface)?.values,
      support(part,sketch),
      part.constraints.filter(r=>sketch.constraintIds.includes(r.id)),
      part.dimensions.filter(d=>sketch.dimensionIds.includes(d.id))
    ];
    if(prev&&equal(prev.link,a)&&equal(sketch,old.get(a.sketchId))&&(!a.owner||!dirty(a.owner))
      &&equal(curveInputs(p),curveInputs(before)))continue;
    const solved=sketch.constraintIds.length||sketch.dimensionIds.length?solver?.solve(p,sketch.id):undefined;
    if(solved&&!solved.converged)throw Error('Проверьте ограничения кривой эскиза');
    const model=a.owner?await render(a.owner):undefined;
    c.values=refreshSpatial(p,a,model,solved?{...sketch,entities:solved.entities}:sketch);
  }
  validateProjectionLinks(p);
  await checkCurveOutputs(p,before,solver);
  validateCadPartSemantics(p);
  if(p.constructions?.some(o=>o.link))validateConstructions(p);
  if(cmd.id==='feature.history'&&(cmd.payload.op==='up'||cmd.payload.op==='down')){
    if(!runtime.verifyHistoryMove)throw Error('Для перестановки группы требуется проверка геометрии');
    if(!equal(before.constructions,p.constructions)||p.sketches.some(s=>!equal(s.entities,old.get(s.id)?.entities)))
      throw Error('Перестановка меняет геометрию связанной проекции, массива или кривой');
    await runtime.verifyHistoryMove(before,p,owner);
    await verifyHistoryConfigurations(before,p,runtime,owner,shared,async(copy,source,activate)=>{
      if(needsAssociations(source,activate))await refreshDependencies(copy,source,activate,runtime,owner,shared);
    });
  }
}
