import type { usePartSketchWorkspace } from '../usePartSketchWorkspace';
import { beginFusionChamfer } from './FusionChamferState';

type PartSketchWorkspace = ReturnType<typeof usePartSketchWorkspace>;

/** Shared Chamfer availability and honest disabled reason without gating on legacy Fillet state. */
export function useFusionChamferCatalog(workspace: PartSketchWorkspace, editorMode: string) {
  const chamferDisabledReason = editorMode !== 'fusion' && editorMode !== 'kompas' ? 'Откройте деталь в КОМПАС или Fusion'
    : !workspace.part ? 'Фаска доступна только для детали'
    : workspace.activeWorkspace === 'sketch' || workspace.sketch ? 'Завершите редактирование эскиза'
    : !workspace.part.bodies.length ? 'Сначала постройте тело'
    : workspace.activeCommand ? 'Завершите текущую операцию' : undefined;
  return { canChamfer: !chamferDisabledReason, chamferDisabledReason, begin: beginFusionChamfer };
}
