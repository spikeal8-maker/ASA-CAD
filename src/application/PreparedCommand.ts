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
import { stockProfile } from './commands/ProfileReferences';
import { rebindComplex } from './commands/ComplexReferences';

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
    cmd.id==='part.dimension.setValue'&&sketch.dimensionIds.includes(cmd.payload.dimensionId);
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
  const apply=(part:CadPartDocument)=>isSketchGrowthCommand(cmd)?applySketchGrowthCommand(part,cmd):applyFeature(part,cmd);
  const sketchId=complexSource(doc,cmd);
  if(!sketchId)return {apply:()=>apply(doc)};
  const solver=runtime.profileSolver??shared;
  return {solver,apply(){
    try{
      const next=structuredClone(doc);
      const result=apply(next);
      if(result.ok&&result.changed){
        rebindComplex(doc,next,sketchId,solver);
        Object.assign(doc,next);
      }
      return result;
    }catch(error){return errorResult(error);}
  }};
}
