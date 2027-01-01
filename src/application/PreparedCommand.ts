import type { CadCommand, CadCommandResult } from '../contracts/commands';
import type { CadDocument, CadPartDocument } from '../contracts/document';
import type { CadRuntimeAdapter } from '../contracts/runtime';
import type { CadSketchSolverAdapter } from '../contracts/sketchSolver';
import { applyDocumentEditCommandTo } from './CadDocumentEditApply';
import { errorResult } from './CadCommandOutcome';
import { isEdit } from './commands/DocumentEdits';
import { needsCore } from './commands/DrawingChange';
import { applyFeature } from './commands/PartFeatures';
import { applySketchGrowthCommand, isSketchGrowthCommand } from './commands/SketchCommandHandlers';
import {formulaDependents,watchFormulas} from './DimensionTable';
import {watchWorkplane,hasWorkplane} from './commands/FollowWorkplane';
import { stockProfile } from './commands/ProfileReferences';
import { rebindComplex } from './commands/ComplexReferences';
import {checkSolvedProfiles,profileChecks} from './commands/SolvedProfileNesting';
import { addsRelation } from '../contracts/sketchChanges';

type Edit=Exclude<CadCommand,{id:'document.rebuild'}>;
interface Prepared {solver?: CadSketchSolverAdapter; apply():CadCommandResult}

function complexSource(part:CadPartDocument,cmd:Edit){
  const first=part.features[0];
  if(first?.type!=='extrude'||first.suppressed||!part.stableReferences.length)return;
  const sketch=part.sketches.find(s=>s.id===first.parameters.sketchId);
  if(!sketch||!['XY','YZ','XZ'].includes(sketch.support))return;
  const changes=cmd.id==='feature.editParameter'&&cmd.payload.featureId===first.id||
    cmd.id==='feature.extrude'&&cmd.payload.editId===first.id||
    cmd.id==='feature.offsetFace'&&cmd.payload.target===first.id||
    cmd.id==='part.dimension.setValue'&&sketch.dimensionIds.includes(cmd.payload.dimensionId)||
    formulaDependents(part,cmd,sketch.dimensionIds);
  if(changes&&!stockProfile(part,first.parameters))return sketch.id;
}

export function prepareCommand(doc:CadDocument,cmd:Edit,shared:CadSketchSolverAdapter|undefined,
  runtime:CadRuntimeAdapter & {readonly profileSolver?:CadSketchSolverAdapter}):Prepared{
  if(isEdit(cmd)){
    const solve=(cmd.id==='draft.batch'||cmd.id==='draft.update')&&
      (doc.kind==='drawing'||doc.kind==='fragment')&&needsCore(doc,cmd);
    return {solver:solve?shared:undefined,apply:()=>applyDocumentEditCommandTo(doc,cmd,shared)};
  }
  if(doc.kind!=='part')throw Error('Command requires a Part document');
  const moveSupport=['feature.editParameter','feature.extrude','feature.offsetFace','part.dimension.setValue'].includes(cmd.id)&&hasWorkplane(doc);
  const apply=(part:CadPartDocument)=>{
    const follow=moveSupport?watchWorkplane(part):undefined;
    const update=watchFormulas(part,cmd);
    const result=isSketchGrowthCommand(cmd)?applySketchGrowthCommand(part,cmd):
      applyFeature(part,cmd,runtime.validateShell?.bind(runtime));
    if(result.ok&&result.changed){update?.();follow?.();}
    return result;
  };
  if(cmd.id==='sketch.change'||cmd.id==='sketch.shape'&&cmd.payload.lines?.length){
    const solver=runtime.profileSolver??shared;
    const source=doc.sketches.find(s=>s.id===cmd.payload.sketchId);
    const relation=addsRelation(cmd.payload.mode);
    if(!relation&&(!solver||!source?.constraintIds.length&&!source?.dimensionIds.length))return {apply:()=>apply(doc)};
    return {solver,apply(){
      try{
        if(!solver)throw Error('Для ограничений нужен решатель эскиза');
        const next=structuredClone(doc);
        const sketch=next.sketches.find(s=>s.id===cmd.payload.sketchId);
        if(!sketch)throw Error('Откройте эскиз');
        // A displayed profile can differ from its saved solver seeds after a
        // dimension edit. Transform exactly what the user saw and selected.
        const solve=()=>{
          const value=solver.solve(next,cmd.payload.sketchId);
          if(!value.ok||!value.converged||value.diagnostics.some(x=>x.severity==='error'))
            throw Error('Несовместимые ограничения. Уточните выбор');
          return value.entities;
        };
        if(sketch.dimensionIds.length||sketch.constraintIds.length)sketch.entities=solve();
        const result=apply(next);
        if(!result.ok||!result.changed)return result;
        const checked=solve();
        if(relation)sketch.entities=checked;
        Object.assign(doc,next);
        return result;
      }catch(error){return errorResult(error);}
    }};
  }
  const sketchId=complexSource(doc,cmd);
  const profiles=profileChecks(doc,cmd);
  if(!sketchId&&!moveSupport&&!profiles.length)return {apply:()=>apply(doc)};
  const solver=sketchId||profiles.length?runtime.profileSolver??shared:undefined;
  return {solver,apply(){
    try{
      const next=structuredClone(doc);
      const result=apply(next);
      if(result.ok&&result.changed){
        if(profiles.length)checkSolvedProfiles(doc,next,profiles,solver);
        if(sketchId)rebindComplex(doc,next,sketchId,solver);
        Object.assign(doc,next);
      }
      return result;
    }catch(error){return errorResult(error);}
  }};
}
