import { useEffect, useSyncExternalStore } from 'react';
import type { usePartSketchWorkspace } from '../usePartSketchWorkspace';
import {
  closeFusionSketchFillet, getFusionSketchFilletStateFor, hasFilletEligibleLines, subscribeFusionSketchFillet,
  syncFusionSketchFilletContext, toggleFusionSketchFillet,
} from './FusionSketchFillet';

type PartSketchWorkspace = ReturnType<typeof usePartSketchWorkspace>;

/** Shared Sketch Fillet availability, honest disabled reasons and document-bound toggle. */
export function useFusionSketchFilletCatalog(
  workspace: PartSketchWorkspace,
  editorMode: string,
  closeOthers: () => void,
) {
  const state = useSyncExternalStore(
    subscribeFusionSketchFillet,
    () => getFusionSketchFilletStateFor(workspace.part ?? null),
    () => getFusionSketchFilletStateFor(workspace.part ?? null),
  );
  useEffect(() => {
    syncFusionSketchFilletContext(workspace.part ?? null, {
      workspace: workspace.activeWorkspace,
      activeSketchId: workspace.activeSketchId,
      activeCommand: workspace.activeCommand,
    });
  }, [workspace.part, workspace.activeWorkspace, workspace.activeSketchId, workspace.activeCommand]);
  const filletDisabledReason = editorMode !== 'fusion' ? 'Скругление доступно в оболочке Fusion'
    : !workspace.sketch ? 'Сначала создайте эскиз'
    : workspace.activeCommand ? 'Завершите текущую операцию'
    : !hasFilletEligibleLines(workspace.sketch) ? 'Создайте два отрезка эскиза'
    : undefined;
  const dismiss = () => closeFusionSketchFillet(workspace.part ?? undefined);
  const selectedLine = workspace.sketch?.entities.find(entity => entity.id === workspace.selectedSketchEntityId && entity.type === 'line');
  const toggle = () => {
    if (!workspace.activeSketchId || workspace.activeCommand) return;
    toggleFusionSketchFillet(workspace.activeSketchId, selectedLine?.id ?? null);
  };
  const activate = () => {
    dismiss();
    closeOthers();
    toggle();
  };
  const props = {
    canFilletSketch: !filletDisabledReason,
    filletDisabledReason,
    filletActive: state.open && state.sketchId === workspace.activeSketchId,
  };
  return { state, filletDisabledReason, dismiss, toggle, activate, props };
}
