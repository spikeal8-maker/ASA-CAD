import { useEffect, useSyncExternalStore } from 'react';
import type { usePartSketchWorkspace } from '../usePartSketchWorkspace';
import { fusionMeasurePanel } from './FusionMeasureState';
import { closeFusionOffset } from './FusionOffset';
import { closeFusionParameters } from './FusionParametersStore';
import {
  closeFusionSketchFillet, getFusionSketchFilletStateFor, hasFilletEligibleLines, subscribeFusionSketchFillet,
  syncFusionSketchFilletContext, toggleFusionSketchFillet,
} from './FusionSketchFillet';
import { closeFusionTrimExtend } from './FusionTrimExtend';

type PartSketchWorkspace = ReturnType<typeof usePartSketchWorkspace>;

/** Shared Sketch Fillet availability, honest disabled reasons and document-bound toggle. */
export function useFusionSketchFilletCatalog(workspace: PartSketchWorkspace, editorMode: string) {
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
  const filletDisabledReason = editorMode !== 'fusion' && editorMode !== 'kompas' ? 'Скругление доступно в КОМПАС и Fusion'
    : !workspace.sketch ? 'Сначала создайте эскиз'
    : workspace.activeCommand ? 'Завершите текущую операцию'
    : !hasFilletEligibleLines(workspace.sketch) ? 'Создайте два отрезка эскиза'
    : undefined;
  const dismiss = () => closeFusionSketchFillet(workspace.part ?? undefined);
  const closeParameters = () => closeFusionParameters(workspace.part ?? undefined);
  const closeOffset = () => closeFusionOffset(workspace.part ?? null);
  const closeMeasure = () => {
    if (fusionMeasurePanel.isOpen()) fusionMeasurePanel.close();
  };
  const dismissTools = () => {
    closeFusionTrimExtend(workspace.part ?? undefined);
    dismiss();
  };
  const closeSiblings = () => {
    closeFusionTrimExtend(workspace.part ?? undefined);
    closeParameters();
    closeOffset();
    closeMeasure();
  };
  const closeForTrimExtend = () => {
    dismiss();
    closeParameters();
    closeOffset();
    closeMeasure();
  };
  const selectedLine = workspace.sketch?.entities.find(entity => entity.id === workspace.selectedSketchEntityId && entity.type === 'line');
  const toggle = () => {
    if (!workspace.activeSketchId || workspace.activeCommand) return;
    toggleFusionSketchFillet(workspace.activeSketchId, selectedLine?.id ?? null);
  };
  const activate = () => {
    dismiss();
    closeSiblings();
    toggle();
  };
  const props = {
    canFilletSketch: !filletDisabledReason,
    filletDisabledReason,
    filletActive: state.open && state.sketchId === workspace.activeSketchId,
  };
  return { state, filletDisabledReason, dismiss, dismissTools, closeForTrimExtend, toggle, activate, props };
}
