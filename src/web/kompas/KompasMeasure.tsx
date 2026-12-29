import React from 'react';
import type { CadDocument } from '../../contracts/document';
import type { CadMeasurementResult } from '../../contracts/measurement';
import { mmPerUnit } from '../../application/drawingViews';
import {materialOf,type PartMaterial} from '../../contracts/partMaterial';
import { useFusionMeasureDialogState } from '../fusion/FusionMeasureData';
import { fusionMeasurePanel, useFusionMeasureHost } from '../fusion/FusionMeasureState';
import { closeFusionMeasurePanel } from '../fusion/FusionMeasurePanelActions';
import { fusionMeasureEdgeAreaStore } from '../fusion/FusionMeasureEdgeArea';
import { KIcon } from './KompasIcon';
import './kompas-measure.css';

type Summary = Extract<CadMeasurementResult, { kind: 'model-summary' }>;
const format = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 4 });
const precise = new Intl.NumberFormat('ru-RU', { maximumSignificantDigits: 5 });

function Metric({ name, label, value, unit }: { name: string; label: string; value: number; unit: string }) {
  const text = value && Math.abs(value) < .001 ? precise.format(value) : format.format(value);
  return <div className="k-metric" data-measure={name} data-value={value}>
    <span>{label}</span><strong>{text} {unit}</strong>
  </div>;
}

function Mass({ result, mm, material }: { result: Summary; mm: number; material?: PartMaterial }) {
  const [input, change] = React.useState(material?String(material.density):'');
  const density = Number(input.trim().replace(',', '.'));
  const volume = result.volume * mm ** 3;
  const mass = volume * density / 1000;
  const valid = /^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(input.trim()) && density > 0 && Number.isFinite(mass);
  if (!(volume > 0 && Number.isFinite(volume))) return <p role="alert">Нет замкнутого тела для расчёта.</p>;
  return <>
    <p>Габариты всей модели по осям</p>
    {['X','Y','Z'].map((axis, i) => <Metric name={axis} key={axis} label={axis}
      value={(result.bounds.max[i] - result.bounds.min[i]) * mm} unit="мм" />)}
    <Metric name="volume" label="Объём" value={volume} unit="мм³" />
    {result.centerOfMass && <>
      <p>Центр масс · однородный материал</p>
      {result.centerOfMass.map((value,i)=><Metric key={i} name={'center-'+'xyz'[i]}
        label={'XYZ'[i]} value={value*mm} unit="мм" />)}
    </>}
    {material&&<p>Материал детали · {material.name}</p>}
    <label className="k-metric">Плотность, г/см³
      <input inputMode="decimal" placeholder="Например, 7,85" autoComplete="off"
        value={input} onChange={e => change(e.target.value)}
        aria-invalid={!!input && !valid} />
    </label>
    {valid ? <Metric name="mass" label="Масса" value={mass} unit="г" />
      : input ? <p role="alert">Укажите положительную плотность.</p>
        : <p>Для расчёта массы введите плотность материала.</p>}
  </>;
}

function Selection({ mm }: { mm: number }) {
  const store = fusionMeasureEdgeAreaStore;
  const { mode, result, error, loading } = React.useSyncExternalStore(store.subscribe, store.snapshot);
  if (loading) return <p>Измерение…</p>;
  if (error) return <p role="alert">{error.message}</p>;
  if (!result) return <p>{mode === 'edge' ? 'Выберите ребро на модели' : 'Выберите грань на модели'}</p>;
  return <>
    {result.kind === 'solid-edge'
      ? <Metric name="length" label="Длина" value={result.length * mm} unit="мм" />
      : <Metric name="area" label="Площадь" value={result.area * mm ** 2} unit="мм²" />}
    {result.signature.radius != null &&
      <Metric name="radius" label="Радиус" value={result.signature.radius * mm} unit="мм" />}
  </>;
}

// The shared application host owns geometry queries, selection and cancellation.
// Only subscribe to measurement data while the KOMPAS tool is open.
function Inspection({ doc }: { doc: CadDocument }) {
  const part = doc.kind === 'part' ? doc : null;
  const host = useFusionMeasureHost();
  const { edgeAreaMode: mode, modelState: state } = useFusionMeasureDialogState({
    document: part, activeSketch: null, selectedSketchEntityId: null, workspace: 'solid',
  }, host, false);
  const title = mode === 'edge' ? 'Длина ребра' : mode === 'face' ? 'Площадь грани' : 'МЦХ модели';
  const mm = mmPerUnit[doc.units];
  return <aside className="k-measure" role="dialog" aria-label={title} data-mode={mode}>
    <header><KIcon name={mode === 'edge' ? 'medge' : mode === 'face' ? 'area' : 'mass'} size={17} />
      <strong>{title}</strong>
      <button type="button" aria-label="Закрыть измерения" onClick={closeFusionMeasurePanel}>×</button>
    </header>
    <div aria-live="polite">
      {mode !== 'none' ? <Selection mm={mm} />
        : state.status === 'ready' ? <Mass key={materialOf(part)?.density} result={state.result} mm={mm} material={materialOf(part)} />
        : state.status === 'error' ? <p role="alert">{state.message}</p>
        : <p>{state.status === 'empty' ? state.reason : 'Измерение модели…'}</p>}
    </div>
  </aside>;
}

export function KompasMeasure({ doc }: { doc: CadDocument }) {
  const open = React.useSyncExternalStore(fusionMeasurePanel.subscribe, fusionMeasurePanel.isOpen);
  return open ? <Inspection key={doc.documentId} doc={doc} /> : null;
}
