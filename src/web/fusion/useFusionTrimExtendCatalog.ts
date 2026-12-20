import { useEffect, useSyncExternalStore } from 'react';
import type { usePartSketchWorkspace } from '../usePartSketchWorkspace';
import {
  closeFusionTrimExtend, getFusionTrimExtendStateFor, hasTrimExtendEligibleEntity,
  subscribeFusionTrimExtend, syncFusionTrimExtendContext, toggleFusionTrimExtend,
} from './FusionTrimExtend';

type PartSketchWorkspace = ReturnType<typeof usePartSketchWorkspace>;

/** Shared Trim/Extend tool state, honest availability reasons and document-bound dismissal. */
export function useFusionTrimExtendCatalog(workspace: PartSketchWorkspace, editorMode: string) {
  const state = useSyncExternalStore(
    subscribeFusionTrimExtend,
    () => getFusionTrimExtendStateFor(workspace.part ?? null),
    () => getFusionTrimExtendStateFor(workspace.part ?? null),
  );
  useEffect(() => {
    syncFusionTrimExtendContext(workspace.part ?? null, {
      workspace: workspace.activeWorkspace,
      activeSketchId: workspace.activeSketchId,
      activeCommand: workspace.activeCommand,
    });
  }, [workspace.part, workspace.activeWorkspace, workspace.activeSketchId, workspace.activeCommand]);
  const trimDisabledReason = editorMode !== 'fusion' && editorMode !== 'kompas' ? 'Обрезка доступна в КОМПАС и Fusion'
    : !workspace.sketch ? 'Сначала создайте эскиз'
    : workspace.activeCommand ? 'Завершите текущую операцию'
    : !hasTrimExtendEligibleEntity(workspace.sketch, 'trim') ? 'Создайте отрезок, окружность или дугу эскиза'
    : undefined;
  const extendDisabledReason = editorMode !== 'fusion' && editorMode !== 'kompas' ? 'Продление доступно в КОМПАС и Fusion'
    : !workspace.sketch ? 'Сначала создайте эскиз'
    : workspace.activeCommand ? 'Завершите текущую операцию'
    : !hasTrimExtendEligibleEntity(workspace.sketch, 'extend') ? 'Создайте отрезок или дугу эскиза'
    : undefined;
  const dismiss = () => closeFusionTrimExtend(workspace.part ?? undefined);
  const toggle = (tool: 'trim' | 'extend') => {
    if (!workspace.activeSketchId || workspace.activeCommand) return;
    toggleFusionTrimExtend(tool, workspace.activeSketchId);
  };
  return { state, trimDisabledReason, extendDisabledReason, dismiss, toggle };
}
