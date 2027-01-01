import type {CadPartDocument} from '../contracts/document';
import type {CadCommandMap} from '../contracts/commands';
import type {CadRuntimeAdapter} from '../contracts/runtime';
import type {CadSketchSolverAdapter} from '../contracts/sketchSolver';
import {prepareCommand} from './PreparedCommand';
import {needsAssociations,refreshDependencies} from './SketchDependencies';

export type MoveEdit={featureId:CadCommandMap['feature.history']['featureId'];op:'up'|'down'};
export type OperationPreviewEdit=CadCommandMap['feature.editParameter']|MoveEdit;

/** Run on the preview worker. The live document, persistence and undo stack
 * never see the tentative command, including an unsuccessful rebuild. */
export async function operationPreview(part:CadPartDocument,edit:OperationPreviewEdit,
  runtime:CadRuntimeAdapter & {readonly profileSolver?:CadSketchSolverAdapter}){
  const copy=structuredClone(part);
  const command='op'in edit?{id:'feature.history' as const,payload:edit}
    :{id:'feature.editParameter' as const,payload:edit};
  const prepared=prepareCommand(copy,command,runtime.profileSolver,runtime);
  await prepared.solver?.init();
  const result=prepared.apply();
  if(!result.ok)throw Error(result.error?.message??'Проверьте параметры операции');
  if(result.changed&&needsAssociations(part,command))
    await refreshDependencies(copy,part,command,runtime,{isCurrent:()=>true});
  return copy;
}
