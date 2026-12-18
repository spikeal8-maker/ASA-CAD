import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { CadPartDocument, CadSketch } from '../../contracts/document';
import type { CadSketchEntityId } from '../../contracts/ids';
import type {
  CadMeasurementResult, CadSketchEntitiesResult,
} from '../../contracts/measurement';
import {
  documentMeasurementKey,
  type FusionMeasureHostSnapshot, type MeasureKeyedState, type MeasureLoadState,
} from './FusionMeasureState';
import { fusionMeasureEdgeAreaStore, type FusionMeasureMode } from './FusionMeasureEdgeArea';
import { closeFusionMeasurePanel } from './FusionMeasurePanelActions';

type ModelSummary = Extract<CadMeasurementResult, { kind: 'model-summary' }>;

function sketchHasMeasurement(result: CadSketchEntitiesResult): boolean {
  return result.entities.length > 0 || result.profileArea !== undefined;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export interface FusionMeasureDialogProps {
  document: Readonly<CadPartDocument> | null;
  activeSketch: Readonly<CadSketch> | null;
  selectedSketchEntityId: string | null;
  workspace: string;
}

export interface FusionMeasureDialogState {
  edgeAreaMode: FusionMeasureMode;
  activeSketch: Readonly<CadSketch> | null;
  sketchState: MeasureLoadState<CadSketchEntitiesResult>;
  sketchResult: CadSketchEntitiesResult | null;
  modelState: MeasureLoadState<ModelSummary>;
  activePicks: string[];
  modelStatus: MeasureLoadState<unknown>['status'];
  subtitle: string;
}

/**
 * Existing Measure data loading (model summary / sketch entities) plus transient
 * solid edge/face selection state. The edge/face command owns its own requests,
 * so model-summary fetching pauses while it is active to avoid superseding it.
 */
export function useFusionMeasureDialogState(
  props: FusionMeasureDialogProps,
  host: FusionMeasureHostSnapshot | null,
  showSketch: boolean,
): FusionMeasureDialogState {
  const { document: doc, activeSketch } = props;
  const adapter = host?.adapter ?? null;
  const recomputeStatus = host?.state.recompute.status ?? null;
  const appMode = host?.state.mode ?? null;
  const documentKey = documentMeasurementKey(doc);
  const activeSketchId = activeSketch?.id ?? null;
  const entitySignature = activeSketch ? activeSketch.entities.map(entity => entity.id).join('|') : '';
  const sketchEntityIds = useMemo(
    () => new Set(activeSketch?.entities.map(entity => entity.id as string) ?? []),
    [activeSketchId, entitySignature],
  );
  const [picks, setPicks] = useState<string[]>([]);
  const lastSelected = useRef<string | null>(null);
  const activePicks = picks.filter(id => sketchEntityIds.has(id));
  const pickKey = activePicks.join('|');

  const edgeSnapshot = useSyncExternalStore(
    fusionMeasureEdgeAreaStore.subscribe,
    fusionMeasureEdgeAreaStore.snapshot,
    fusionMeasureEdgeAreaStore.snapshot,
  );
  const edgeAreaMode = edgeSnapshot.mode;

  const modelKey = `${documentKey}|${recomputeStatus ?? ''}|${appMode ?? ''}`;
  const sketchKey = `${documentKey}|${activeSketchId ?? ''}|${pickKey}`;
  const [modelRecord, setModelRecord] = useState<MeasureKeyedState<ModelSummary>>({ key: '', state: { status: 'loading' } });
  const [sketchRecord, setSketchRecord] = useState<MeasureKeyedState<CadSketchEntitiesResult>>({ key: '', state: { status: 'loading' } });
  const modelState: MeasureLoadState<ModelSummary> = modelRecord.key === modelKey
    ? modelRecord.state : { status: 'loading' };
  const sketchState: MeasureLoadState<CadSketchEntitiesResult> = sketchRecord.key === sketchKey
    ? sketchRecord.state : { status: 'loading' };

  useEffect(() => {
    if (!showSketch || !activeSketch) {
      lastSelected.current = null;
      if (picks.length) setPicks([]);
      return;
    }
    const current = props.selectedSketchEntityId && sketchEntityIds.has(props.selectedSketchEntityId)
      ? props.selectedSketchEntityId : null;
    if (current === lastSelected.current) return;
    lastSelected.current = current;
    if (!current) { setPicks([]); return; }
    setPicks(previous => {
      const valid = previous.filter(id => sketchEntityIds.has(id));
      if (valid.length === 0) return [current];
      if (valid.length === 1) return valid[0] === current ? valid : [valid[0], current];
      if (valid[1] === current) return valid;
      return [current];
    });
  }, [showSketch, activeSketchId, props.selectedSketchEntityId, sketchEntityIds]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (fusionMeasureEdgeAreaStore.snapshot().mode !== 'none') {
        event.preventDefault();
        event.stopPropagation();
      }
      closeFusionMeasurePanel();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, []);

  useEffect(() => {
    if (showSketch || edgeAreaMode !== 'none') return;
    const key = modelKey, empty = (reason: string) => setModelRecord({ key, state: { status: 'empty', reason } });
    if (!doc) { empty('Документ детали недоступен для измерения.'); return; }
    if (!adapter) { setModelRecord({ key, state: { status: 'loading' } }); return; }
    if (recomputeStatus === 'running' || appMode === 'rebuilding') {
      setModelRecord({ key, state: { status: 'loading' } }); return;
    }
    if (!doc.features.some(feature => !feature.suppressed)) {
      empty('В модели ещё нет тела. Создайте эскиз и выдавливание.'); return;
    }
    let cancelled = false;
    setModelRecord({ key, state: { status: 'loading' } });
    void adapter.measure(doc, { kind: 'model-summary' }).then(result => {
      if (cancelled) return;
      if (result.kind !== 'model-summary') {
        setModelRecord({ key, state: { status: 'error', message: 'Неожиданный результат измерения модели.' } }); return;
      }
      setModelRecord({ key, state: { status: 'ready', result } });
    }).catch(error => {
      if (cancelled) return;
      const message = errorMessage(error);
      if (/no measurable B-Rep/i.test(message)) empty('В модели нет построенного тела для измерения.');
      else if (/superseded/i.test(message)) setModelRecord({ key, state: { status: 'loading' } });
      else setModelRecord({ key, state: { status: 'error', message: `Не удалось измерить модель: ${message}` } });
    });
    return () => { cancelled = true; };
  }, [showSketch, edgeAreaMode, adapter, modelKey, doc, recomputeStatus, appMode]);

  useEffect(() => {
    if (!showSketch) return;
    const key = sketchKey, empty = (reason: string) => setSketchRecord({ key, state: { status: 'empty', reason } });
    if (!doc) { empty('Документ детали недоступен для измерения.'); return; }
    if (!activeSketch) { empty('Нет активного эскиза. Откройте эскиз для 2D-измерений.'); return; }
    if (!adapter) { setSketchRecord({ key, state: { status: 'loading' } }); return; }
    let cancelled = false;
    const entityIds = (pickKey ? pickKey.split('|') : []) as CadSketchEntityId[];
    setSketchRecord({ key, state: { status: 'loading' } });
    void adapter.measure(doc, { kind: 'sketch-entities', sketchId: activeSketch.id, entityIds }).then(result => {
      if (cancelled) return;
      if (result.kind !== 'sketch-entities') {
        setSketchRecord({ key, state: { status: 'error', message: 'Неожиданный результат измерения эскиза.' } }); return;
      }
      setSketchRecord({ key, state: { status: 'ready', result } });
    }).catch(error => {
      if (cancelled) return;
      setSketchRecord({ key, state: { status: 'error', message: `Не удалось измерить эскиз: ${errorMessage(error)}` } });
    });
    return () => { cancelled = true; };
  }, [showSketch, adapter, sketchKey, doc, activeSketch, activeSketchId, pickKey]);

  const sketchResult = sketchState.status === 'ready' ? sketchState.result : null;
  const sketchHasValue = Boolean(sketchResult && sketchHasMeasurement(sketchResult));
  const sketchStatus = sketchState.status === 'ready' && !sketchHasValue ? 'empty' : sketchState.status;
  const edgeStatus: MeasureLoadState<unknown>['status'] = edgeSnapshot.loading ? 'loading'
    : edgeSnapshot.error ? 'error' : edgeSnapshot.result ? 'ready' : 'loading';
  const modelStatus = edgeAreaMode !== 'none'
    ? edgeStatus : showSketch ? sketchStatus : modelState.status;
  const subtitle = edgeAreaMode !== 'none'
    ? edgeAreaMode === 'edge' ? 'Ребро · B-Rep' : 'Грань · B-Rep'
    : showSketch
      ? activeSketch ? `Эскиз · ${activeSketch.name}` : 'Эскиз'
      : 'Модель · B-Rep';

  return {
    edgeAreaMode, activeSketch, sketchState, sketchResult, modelState, activePicks, modelStatus, subtitle,
  };
}
