import { useSyncExternalStore } from 'react';
import { boxAdditiveAvailability } from '../../application/commands/BoxFeature';
import type { usePartSketchWorkspace } from '../usePartSketchWorkspace';
import { holeWizard } from './HoleWizard';

type PartSketchWorkspace = ReturnType<typeof usePartSketchWorkspace>;

/** Shared Hole Wizard and additive Box availability plus honest disabled reasons. */
export function useFusionBoxHoleCatalog(workspace: PartSketchWorkspace, editorMode: string) {
  const holeState = useSyncExternalStore(holeWizard.subscribe, holeWizard.snapshot);
  const supportsHoles = editorMode === 'fusion' || editorMode === 'kompas';
  const canHoleWizard = supportsHoles && holeState.eligible && holeState.stage === 'idle' && !workspace.activeCommand;
  const holeWizardDisabledReason = !supportsHoles ? 'Мастер отверстий доступен в КОМПАС и Fusion'
    : !holeState.eligible ? holeState.disabledReason
    : workspace.activeCommand ? 'Завершите текущую операцию' : undefined;
  const additiveBox = workspace.part ? boxAdditiveAvailability(workspace.part) : null;
  const boxDisabledReason = !workspace.part ? 'Брусок доступен только для детали'
    : additiveBox && !additiveBox.enabled ? additiveBox.reason
    : workspace.activeWorkspace === 'sketch' || workspace.sketch ? 'Завершите редактирование эскиза'
    : workspace.activeCommand ? 'Завершите текущую операцию' : undefined;
  return { holeState, canHoleWizard, holeWizardDisabledReason, boxDisabledReason };
}
