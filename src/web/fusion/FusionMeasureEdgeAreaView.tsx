import React, { useSyncExternalStore } from 'react';
import { fusionMeasureEdgeAreaStore } from './FusionMeasureEdgeArea';
import './FusionMeasureEdgeAreaView.css';

function fmt(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const rounded = Math.round(value * 1000) / 1000;
  return (Object.is(rounded, -0) ? 0 : rounded).toString().replace('.', ',');
}

function dataNumber(value: number): string {
  return String(Math.round(value * 1e9) / 1e9);
}

function MeasureRow({ metric, label, value, unit }: {
  metric: string;
  label: string;
  value: number;
  unit: string;
}) {
  return (
    <div className="live-measure-row live-measure-solid-row" data-measure={metric} data-value={dataNumber(value)}>
      <span>{label}</span>
      <strong>{fmt(value)} {unit}</strong>
    </div>
  );
}

const PROMPT: Readonly<Record<'edge' | 'face', string>> = {
  edge: 'Выберите ребро модели для измерения',
  face: 'Выберите грань модели для измерения',
};

const TITLE: Readonly<Record<'edge' | 'face', string>> = {
  edge: 'Ребро модели',
  face: 'Грань модели',
};

export function FusionMeasureEdgeAreaView() {
  const snapshot = useSyncExternalStore(
    fusionMeasureEdgeAreaStore.subscribe,
    fusionMeasureEdgeAreaStore.snapshot,
    fusionMeasureEdgeAreaStore.snapshot,
  );
  if (snapshot.mode === 'none') return null;
  const mode = snapshot.mode;
  return (
    <div className="live-measure-edge-area" data-measure-mode={mode}>
      {snapshot.loading ? (
        <div className="live-measure-state" role="status">{mode === 'edge' ? 'Измерение ребра…' : 'Измерение грани…'}</div>
      ) : snapshot.error ? (
        <div className="live-measure-state is-error" role="alert"
          data-measure-error={snapshot.error.code ?? 'unknown'}>{snapshot.error.message}</div>
      ) : snapshot.result ? (
        <section className="live-measure-section" data-measure-section={mode}>
          <h4>{TITLE[mode]}</h4>
          {snapshot.result.kind === 'solid-edge' ? (
            <MeasureRow metric="solid-edge-length" label="Длина ребра" value={snapshot.result.length} unit="мм" />
          ) : (
            <MeasureRow metric="solid-face-area" label="Площадь" value={snapshot.result.area} unit="мм²" />
          )}
          <p className="live-measure-hint">
            Значение рассчитано по B-Rep OpenCascade текущей модели. Измерение не изменяет документ и историю.
          </p>
        </section>
      ) : (
        <p className="live-measure-hint" data-measure-prompt={mode}>{PROMPT[mode]}</p>
      )}
    </div>
  );
}
