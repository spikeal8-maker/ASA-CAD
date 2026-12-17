import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { CadPartDocument, CadSketch } from '../../contracts/document';
import type { CadSketchEntityId } from '../../contracts/ids';
import type { CadSketchEntitiesResult } from '../../contracts/measurement';
import {
  documentMeasurementKey, fusionMeasurePanel, useFusionMeasureHost,
  type FusionMeasureHostSnapshot, type MeasureKeyedState, type MeasureLoadState,
} from './FusionMeasureState';
import {
  ModelSummaryView, SketchMeasurementsView, sketchHasMeasurement, type ModelSummary,
} from './FusionMeasureView';
import { LiveIcon } from './LiveIcon';
import './FusionMeasurePanel.css';

export interface FusionMeasurePanelProps {
  document: Readonly<CadPartDocument> | null;
  activeSketch: Readonly<CadSketch> | null;
  selectedSketchEntityId: string | null;
  workspace: string;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function FusionMeasurePanel(props: FusionMeasurePanelProps) {
  const open = useSyncExternalStore(fusionMeasurePanel.subscribe, fusionMeasurePanel.isOpen, fusionMeasurePanel.isOpen);
  const host = useFusionMeasureHost();
  if (!open) return null;
  const showSketch = props.workspace === 'sketch';
  const key = [
    host?.registrationId ?? 0,
    host?.documentEpoch ?? 0,
    props.document?.documentId ?? '',
    showSketch ? `sketch:${props.activeSketch?.id ?? ''}` : 'solid',
  ].join(':');
  return <MeasureDialog key={key} {...props} host={host} showSketch={showSketch} />;
}

function MeasureDialog(props: FusionMeasurePanelProps & {
  host: FusionMeasureHostSnapshot | null;
  showSketch: boolean;
}) {
  const { host, activeSketch, showSketch } = props;
  const doc = props.document;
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
      if (event.key === 'Escape') fusionMeasurePanel.close();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, []);

  useEffect(() => {
    if (showSketch) return;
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
  }, [showSketch, adapter, modelKey, doc, recomputeStatus, appMode]);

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
  const modelStatus = showSketch ? sketchStatus : modelState.status;
  const subtitle = showSketch
    ? activeSketch ? `Эскиз · ${activeSketch.name}` : 'Эскиз'
    : 'Модель · B-Rep';

  return (
    <aside className="live-measure-panel" role="dialog" aria-label="Измерить"
      data-testid="fusion-measure-panel" data-measure-workspace={showSketch ? 'sketch' : 'solid'}
      data-measure-status={modelStatus}>
      <header>
        <LiveIcon id="MeasureCommand" size={27} />
        <div><strong>Измерить</strong><small>{subtitle}</small></div>
        <button type="button" className="live-measure-close" aria-label="Закрыть измерения"
          title="Закрыть измерения" onClick={() => fusionMeasurePanel.close()}>×</button>
      </header>
      <div className="live-measure-body">
        {showSketch ? (
          sketchState.status === 'loading' ? (
            <div className="live-measure-state" role="status">Измерение эскиза…</div>
          ) : sketchState.status === 'empty' ? (
            <div className="live-measure-state" role="status" data-measure-empty="true">{sketchState.reason}</div>
          ) : sketchState.status === 'error' ? (
            <div className="live-measure-state is-error" role="alert">{sketchState.message}</div>
          ) : sketchResult && (
            <SketchMeasurementsView result={sketchResult} sketch={activeSketch} activePicks={activePicks} />
          )
        ) : (
          modelState.status === 'loading' ? (
            <div className="live-measure-state" role="status">Измерение модели…</div>
          ) : modelState.status === 'empty' ? (
            <div className="live-measure-state" role="status" data-measure-empty="true">{modelState.reason}</div>
          ) : modelState.status === 'error' ? (
            <div className="live-measure-state is-error" role="alert">{modelState.message}</div>
          ) : (
            <ModelSummaryView result={modelState.result} />
          )
        )}
      </div>
      <footer>
        <small>{showSketch ? 'Геометрия документа' : 'B-Rep OpenCascade'}</small>
        <button type="button" className="live-measure-done" onClick={() => fusionMeasurePanel.close()}>Закрыть</button>
      </footer>
    </aside>
  );
}
