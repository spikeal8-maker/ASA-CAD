import { useSyncExternalStore } from 'react';
import type { usePartSketchWorkspace } from '../usePartSketchWorkspace';
import { closeFusionShell, getFusionShellStateFor, openFusionShell, subscribeFusionShell } from './FusionShell';

type PartSketchWorkspace = ReturnType<typeof usePartSketchWorkspace>;

/** Shared Shell availability, honest disabled reasons and document-bound open/close actions. */
export function useFusionShellCatalog(
  workspace: PartSketchWorkspace,
  editorMode: string,
  blockedReason?: string,
) {
  const shellState = useSyncExternalStore(
    subscribeFusionShell,
    () => getFusionShellStateFor(workspace.part ?? null),
    () => getFusionShellStateFor(workspace.part ?? null),
  );
  const shellDisabledReason = editorMode !== 'fusion' && editorMode !== 'kompas' ? 'Откройте деталь в КОМПАС или Fusion'
    : !workspace.part ? 'Оболочка доступна только для детали'
    : workspace.activeWorkspace === 'sketch' || workspace.sketch ? 'Завершите редактирование эскиза'
    : blockedReason ?? undefined;
  const reason = shellDisabledReason ?? (workspace.activeCommand ? 'Завершите текущую операцию'
    : workspace.part && workspace.part.bodies.length === 0 ? 'Сначала создайте тело'
    : undefined);
  const dismiss = () => closeFusionShell(workspace.part ?? undefined);
  const open = () => openFusionShell(workspace.part ?? undefined);
  return { shellState, shellDisabledReason: reason, dismiss, open };
}
