import { useSyncExternalStore } from 'react';
import type { usePartSketchWorkspace } from '../usePartSketchWorkspace';
import { fusionMeasurePanel } from './FusionMeasureState';
import { closeFusionOffset, getFusionOffsetStateFor, openFusionOffset, subscribeFusionOffset } from './FusionOffset';
import { closeFusionParameters } from './FusionParametersStore';

type PartSketchWorkspace = ReturnType<typeof usePartSketchWorkspace>;

/** Shared Sketch Offset availability and document-bound open/close actions. */
export function useFusionOffsetCatalog(workspace: PartSketchWorkspace, editorMode: string) {
  const offsetState = useSyncExternalStore(
    subscribeFusionOffset,
    () => getFusionOffsetStateFor(workspace.part ?? null),
    () => getFusionOffsetStateFor(workspace.part ?? null),
  );
  const selectedSketchEntity = workspace.sketch?.entities.find(
    entity => entity.id === workspace.selectedSketchEntityId,
  ) ?? null;
  const offsetEntitySupported = selectedSketchEntity?.type === 'line'
    || selectedSketchEntity?.type === 'circle' || selectedSketchEntity?.type === 'arc';
  const offsetDisabledReason = editorMode !== 'fusion' && editorMode !== 'kompas' ? 'Смещение доступно в КОМПАС и Fusion'
    : !workspace.sketch ? 'Сначала создайте эскиз'
    : workspace.activeCommand ? 'Завершите текущую операцию'
    : !workspace.selectedSketchEntityId ? 'Выберите отрезок, окружность или дугу эскиза'
    : !offsetEntitySupported ? 'Смещение поддерживается только для отрезков, окружностей и дуг'
    : offsetState.open ? 'Смещение уже открыто'
    : undefined;
  const dismiss = () => closeFusionOffset(workspace.part ?? null);
  const open = () => {
    if (!workspace.activeSketchId || !workspace.selectedSketchEntityId) return;
    closeFusionParameters(workspace.part ?? undefined);
    if (fusionMeasurePanel.isOpen()) fusionMeasurePanel.close();
    openFusionOffset(workspace.activeSketchId, workspace.selectedSketchEntityId);
  };
  return { offsetDisabledReason, dismiss, open };
}
