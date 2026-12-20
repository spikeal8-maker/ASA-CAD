import { useEffect, useLayoutEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import type { CadApplication } from '../contracts/application';
import type { CadDocument } from '../contracts/document';
import type { CadViewportPick } from '../contracts/render';
import type { CadWorkspacePanel, PartSketchSelectionMode, SetWorkspace } from './PartSketchWorkspaceTypes';
import { partDocument } from './PartSketchWorkspaceModel';
import { commitFusionChamfer } from './fusion/FusionChamferCommit';
import {
  fusionChamferStore,
  registerFusionChamferBridge,
  unregisterFusionChamferBridge,
} from './fusion/FusionChamferState';

export interface PartChamferControllerOptions {
  app: CadApplication;
  document: Readonly<CadDocument>;
  selectedPick: CadViewportPick | null;
  renderModelAvailable: boolean;
  setActiveCommand: Dispatch<SetStateAction<string | null>>;
  setActiveWorkspace: SetWorkspace;
  setPanel(panel: CadWorkspacePanel): void;
  setNotice(message: string): void;
  clearTransientSelection(): void;
  beginPartSelection(mode: PartSketchSelectionMode): void;
}

/**
 * Chamfer shares the frozen feature controller's live app/selection setters
 * through this non-frozen bridge; no second command handler or runtime exists.
 */
export function usePartChamferController(options: PartChamferControllerOptions): void {
  const token = useRef<symbol | null>(null);
  if (!token.current) token.current = Symbol('fusion-chamfer');

  function begin(): void {
    const part = partDocument(options.app.getDocument());
    if (!part || part.bodies.length === 0) {
      options.setNotice('Сначала постройте тело');
      return;
    }
    if (!options.renderModelAvailable) {
      options.setNotice('Модель ещё не готова');
      return;
    }
    fusionChamferStore.begin();
    options.setActiveCommand('part.chamfer');
    options.setPanel('parameters');
    options.setActiveWorkspace('solid');
    options.beginPartSelection('edge');
    options.setNotice(options.selectedPick?.kind==='edge' ? 'Задайте расстояние фаски' : 'Выберите ребро модели для фаски');
  }

  function cancel(): void {
    fusionChamferStore.cancel();
  }

  useLayoutEffect(() => {
    registerFusionChamferBridge(token.current!, {
      app: options.app,
      document: options.document,
      selectedPick: options.selectedPick,
      begin,
      cancel,
      commit: () => commitFusionChamfer({
        app: options.app,
        document: options.document,
        selectedPick: options.selectedPick,
        report: (message) => { options.setNotice(message); },
        done: (message) => {
          options.setActiveCommand(null);
          options.setPanel('tree');
          options.setActiveWorkspace('solid');
          options.clearTransientSelection();
          options.setNotice(message);
        },
      }),
    });
  });

  useEffect(() => () => {
    if (token.current) unregisterFusionChamferBridge(token.current);
  }, []);
}
