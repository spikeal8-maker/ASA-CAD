import { useEditorMode } from './EditorMode';
import { useCallback, useState } from 'react';
import type { CadViewportViewName } from './viewport/ViewportCameraController';

/** Same shape as CadViewportViewCommand: a monotonically numbered camera request. */
export interface ViewportViewCommand {
  sequence: number;
  view: CadViewportViewName;
}

const viewportViewByLabel: Record<string, CadViewportViewName> = {
  'Влево': 'pan-left', 'Вправо': 'pan-right', 'Вверх': 'pan-up', 'Вниз': 'pan-down',
  'Увеличить масштаб': 'zoom-in', 'Уменьшить масштаб': 'zoom-out',
  'Показать всё': 'fit', 'Спереди': 'front', 'Сзади': 'back', 'Сверху': 'top',
  'Снизу': 'bottom', 'Слева': 'left', 'Справа': 'right', 'Изометрия': 'isometric', 'Диметрия': 'dimetric',
};

/** Ribbon, quick-access and shortcut view requests as one viewport camera command stream. */
export function useViewportViewCommands() {
  const [viewName, setViewName] = useState('Изометрия');
  // A pan or zoom on the workplane must not be replayed on the model camera.
  const [solid, setSolid] = useState<ViewportViewCommand>({ sequence:0, view:'isometric' });
  const [plane, setPlane] = useState<ViewportViewCommand>({ sequence:0, view:'isometric' });
  const workplane = useEditorMode() === 'vassalite';
  const viewCommand = workplane ? plane : solid;
  const setViewCommand = workplane ? setPlane : setSolid;
  const requestViewportCommand = useCallback(
    (view: CadViewportViewName) => setViewCommand((current) => ({ sequence: current.sequence + 1, view })),
    [setViewCommand],
  );
  const requestView = useCallback((label: string) => {
    const view = viewportViewByLabel[label];
    if (!view) return;
    if (!view.startsWith('zoom-') && !view.startsWith('pan-')) setViewName(label);
    requestViewportCommand(view);
  }, [requestViewportCommand]);
  return { viewName, viewCommand, requestView, requestViewportCommand };
}
