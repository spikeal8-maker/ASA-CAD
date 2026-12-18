import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type Dispatch, type SetStateAction } from 'react';
import type { CadApplication } from '../contracts/application';
import type { CadDocument } from '../contracts/document';
import type { CadViewportPick } from '../contracts/render';
import type { CadMeasurementRequest } from '../contracts/measurement';
import type { CadWorkspacePanel, PartSketchSelectionMode, SetWorkspace } from './PartSketchWorkspaceTypes';
import { useEditorMode } from './EditorMode';
import { partDocument } from './PartSketchWorkspaceModel';
import { fusionMeasurePanel, useFusionMeasureHost } from './fusion/FusionMeasureState';
import {
  fusionMeasureEdgeAreaStore,
  fusionMeasureFailure,
  registerFusionMeasureEdgeAreaBridge,
  unregisterFusionMeasureEdgeAreaBridge,
  type FusionMeasureMode,
} from './fusion/FusionMeasureEdgeArea';

export interface PartMeasureControllerOptions {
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

type MeasureTarget = Exclude<FusionMeasureMode, 'none'>;

/**
 * Read-only Measure for a selected solid edge or face. Measurement results and
 * topology signatures stay transient; document and history are never modified.
 */
export function usePartMeasureController(options: PartMeasureControllerOptions): void {
  const token = useRef<symbol | null>(null);
  if (!token.current) token.current = Symbol('fusion-measure');
  const active = useRef(false);
  const requestSeq = useRef(0);
  const lastPick = useRef<CadViewportPick | null>(null);
  const lastResolveKey = useRef('');
  const hostKey = useRef('');
  // The controller is mounted through the shared workspace hook, which also runs
  // for KOMPAS documents. Subscribing to the Fusion host only for Fusion parts
  // avoids extra host notifications interfering with KOMPAS drawing saves.
  const enabled = useEditorMode() === 'fusion' && options.document.kind === 'part';
  const host = useFusionMeasureHost(enabled);
  const snapshot = useSyncExternalStore(
    fusionMeasureEdgeAreaStore.subscribe,
    fusionMeasureEdgeAreaStore.snapshot,
    fusionMeasureEdgeAreaStore.snapshot,
  );

  function resetLocal(): void {
    active.current = false;
    requestSeq.current += 1;
    lastPick.current = null;
    lastResolveKey.current = '';
    hostKey.current = '';
  }

  function cancel(): void {
    if (!active.current && fusionMeasureEdgeAreaStore.snapshot().mode === 'none') return;
    resetLocal();
    fusionMeasureEdgeAreaStore.cancel();
    options.setActiveCommand(null);
    options.setPanel('tree');
    options.setActiveWorkspace('solid');
    options.clearTransientSelection();
    options.setNotice('Команда отменена');
    fusionMeasurePanel.close();
  }

  function begin(next: MeasureTarget): void {
    const part = partDocument(options.app.getDocument());
    if (!part || part.bodies.length === 0) {
      options.setNotice('Сначала постройте тело');
      return;
    }
    if (!options.renderModelAvailable || !host) {
      options.setNotice('Модель ещё не готова');
      return;
    }
    resetLocal();
    active.current = true;
    hostKey.current = `${host.registrationId}:${host.documentEpoch}`;
    fusionMeasureEdgeAreaStore.begin(next);
    fusionMeasurePanel.open();
    options.setActiveCommand(next === 'edge' ? 'part.measureEdge' : 'part.measureArea');
    options.setActiveWorkspace('solid');
    options.beginPartSelection(next);
    options.setNotice(next === 'edge' ? 'Выберите ребро модели для измерения' : 'Выберите грань модели для измерения');
  }

  useLayoutEffect(() => {
    if (!enabled) {
      if (token.current) unregisterFusionMeasureEdgeAreaBridge(token.current);
      return;
    }
    registerFusionMeasureEdgeAreaBridge(token.current!, {
      app: options.app,
      document: options.document,
      selectedPick: options.selectedPick,
      begin,
      cancel,
    });
  });

  useEffect(() => () => {
    active.current = false;
    requestSeq.current += 1;
    fusionMeasureEdgeAreaStore.cancel();
    if (token.current) unregisterFusionMeasureEdgeAreaBridge(token.current);
  }, []);

  useEffect(() => {
    if (!active.current) return;
    if (!host) {
      resetLocal();
      fusionMeasureEdgeAreaStore.cancel();
      return;
    }
    const currentHostKey = `${host.registrationId}:${host.documentEpoch}`;
    if (hostKey.current && currentHostKey !== hostKey.current) {
      cancel();
      return;
    }
    if (!hostKey.current) hostKey.current = currentHostKey;
    const currentMode = fusionMeasureEdgeAreaStore.snapshot().mode;
    if (currentMode !== 'edge' && currentMode !== 'face') return;
    const adapter = host.adapter;
    const doc = options.document;
    const pick = options.selectedPick;
    const resolveKey = `${currentHostKey}:${host.revision}:${doc.documentId}`;
    const start = (keepSignature: boolean, request: CadMeasurementRequest) => {
      const id = ++requestSeq.current;
      lastResolveKey.current = resolveKey;
      fusionMeasureEdgeAreaStore.loading(keepSignature);
      void adapter.measure(doc, request).then(result => {
        if (!active.current || id !== requestSeq.current) return;
        if (result.kind !== 'solid-edge' && result.kind !== 'solid-face') {
          fusionMeasureEdgeAreaStore.fail({ message: 'Неожиданный результат измерения геометрии.' });
          return;
        }
        fusionMeasureEdgeAreaStore.setResult(result);
      }).catch(error => {
        if (!active.current || id !== requestSeq.current) return;
        fusionMeasureEdgeAreaStore.fail(fusionMeasureFailure(error));
      });
    };
    if (pick && pick !== lastPick.current) {
      lastPick.current = pick;
      if (pick.kind !== currentMode) return;
      start(false, currentMode === 'edge'
        ? { kind: 'solid-edge', point: pick.point }
        : { kind: 'solid-face', point: pick.point });
      return;
    }
    if (snapshot.signature && resolveKey !== lastResolveKey.current) {
      if (snapshot.signature.kind === 'edge' && currentMode === 'edge') {
        start(true, { kind: 'solid-edge', signature: snapshot.signature });
      } else if (snapshot.signature.kind === 'face' && currentMode === 'face') {
        start(true, { kind: 'solid-face', signature: snapshot.signature });
      }
    }
  }, [host, snapshot.mode, snapshot.signature, options.selectedPick, options.document]);
}
