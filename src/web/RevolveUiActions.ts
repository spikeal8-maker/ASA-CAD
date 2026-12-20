import { useSyncExternalStore } from 'react';
import type { CadPartDocument, CadSketch } from '../contracts/document';
import type { CadSketchId } from '../contracts/ids';
import {
  getFusionRevolveStateFor, openFusionRevolve, revolveAvailability, subscribeFusionRevolve,
  type FusionRevolveOperation,
} from './fusion/FusionRevolve';
import { closeFusionBox } from './fusion/FusionBox';
import { closeFusionOffset } from './fusion/FusionOffset';
import { closeFusionParameters } from './fusion/FusionParametersStore';
import { fusionMeasurePanel } from './fusion/FusionMeasureState';
import { useSelectedPartSketchId } from './PartSketchSelection';

export interface RevolveWorkspaceView {
  part: Readonly<CadPartDocument> | null;
  sketch: Readonly<CadSketch> | null;
  activeSketchId: CadSketchId | null;
  activeCommand: string | null;
}

const supportsRevolve = (mode: string) => mode === 'fusion' || mode === 'kompas';

export function revolveActionReason(
  workspace: RevolveWorkspaceView,
  editorMode: string,
  cut: boolean,
  panelOpen = false,
): string | undefined {
  if (!supportsRevolve(editorMode)) {
    return cut ? 'Вырезание вращением доступно в КОМПАС и Fusion' : 'Элемент вращения доступен в КОМПАС и Fusion';
  }
  const availability = revolveAvailability(workspace.part, workspace.sketch, workspace.activeSketchId, cut);
  if (!availability.enabled) return availability.reason;
  if (workspace.activeCommand) return 'Завершите текущую операцию';
  if (panelOpen) return cut ? 'Вырезание вращением уже открыто' : 'Элемент вращения уже открыт';
  return undefined;
}

/** Revolve handlers and honest disablement for the shared desktop/mobile/search catalog. */
export function useRevolveUiCatalog(workspace: RevolveWorkspaceView, editorMode: string) {
  const state = useSyncExternalStore(
    subscribeFusionRevolve,
    () => getFusionRevolveStateFor(workspace.part ?? null),
    () => getFusionRevolveStateFor(workspace.part ?? null),
  );
  useSelectedPartSketchId(workspace.part);
  const addReason = revolveActionReason(workspace, editorMode, false, state.open);
  const cutReason = revolveActionReason(workspace, editorMode, true, state.open);
  const open = (operation: FusionRevolveOperation) => {
    if (!supportsRevolve(editorMode) || workspace.activeCommand) return;
    closeFusionBox(workspace.part ?? undefined);
    closeFusionOffset(workspace.part ?? null);
    closeFusionParameters(workspace.part ?? undefined);
    if (fusionMeasurePanel.isOpen()) fusionMeasurePanel.close();
    openFusionRevolve(operation, workspace.part ?? undefined);
  };
  return {
    revolve: () => open('add'),
    cutRevolve: () => open('cut'),
    state: {
      canRevolve: !addReason,
      revolveDisabledReason: addReason,
      canCutRevolve: !cutReason,
      cutRevolveDisabledReason: cutReason,
    },
  };
}
