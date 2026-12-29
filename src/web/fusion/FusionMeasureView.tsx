import React from 'react';
import type { CadSketch } from '../../contracts/document';
import {materialOf} from '../../contracts/partMaterial';
import type {CadPartDocument} from '../../contracts/document';
import {mmPerUnit} from '../../application/drawingViews';
import type {
  CadMeasurementResult,
  CadSketchEntitiesResult,
  CadSketchEntityMeasurement,
} from '../../contracts/measurement';

export type ModelSummary = Extract<CadMeasurementResult, { kind: 'model-summary' }>;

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
  value: number | string;
  unit?: string;
}) {
  const shown = typeof value === 'number' ? fmt(value) : value;
  return (
    <div className="live-measure-row" data-measure={metric}
      data-value={typeof value === 'number' ? dataNumber(value) : value}>
      <span>{label}</span>
      <strong>{shown}{unit ? ` ${unit}` : ''}</strong>
    </div>
  );
}

function EntityRows({ item }: { item: CadSketchEntityMeasurement }) {
  if (item.entityType === 'line') {
    return item.length !== undefined && Number.isFinite(item.length)
      ? <MeasureRow metric="line-length" label="Длина" value={item.length} unit="мм" />
      : null;
  }
  if (item.entityType === 'circle') {
    return <>
      {item.radius !== undefined && <MeasureRow metric="circle-radius" label="Радиус" value={item.radius} unit="мм" />}
      {item.diameter !== undefined && <MeasureRow metric="circle-diameter" label="Диаметр" value={item.diameter} unit="мм" />}
      {item.circumference !== undefined && <MeasureRow metric="circle-circumference" label="Длина окружности" value={item.circumference} unit="мм" />}
      {item.area !== undefined && <MeasureRow metric="circle-area" label="Площадь" value={item.area} unit="мм²" />}
    </>;
  }
  return <>
    {item.radius !== undefined && <MeasureRow metric="arc-radius" label="Радиус" value={item.radius} unit="мм" />}
    {item.diameter !== undefined && <MeasureRow metric="arc-diameter" label="Диаметр" value={item.diameter} unit="мм" />}
    {item.arcLength !== undefined && <MeasureRow metric="arc-length" label="Длина дуги" value={item.arcLength} unit="мм" />}
    {item.sweepDegrees !== undefined && <MeasureRow metric="arc-angle" label="Угол дуги" value={item.sweepDegrees} unit="°" />}
    {item.chord !== undefined && <MeasureRow metric="arc-chord" label="Хорда" value={item.chord} unit="мм" />}
  </>;
}

export function entityLabel(sketch: Readonly<CadSketch> | null, id: string): string {
  const index = sketch ? sketch.entities.findIndex(entity => entity.id === id) : -1;
  const entity = index >= 0 ? sketch?.entities[index] : undefined;
  const kind = entity?.type === 'line' ? 'Отрезок'
    : entity?.type === 'circle' ? 'Окружность'
      : entity?.type === 'arc' ? 'Дуга' : 'Элемент';
  if (index < 0 || !sketch || !entity) return kind;
  const ordinal = sketch.entities.slice(0, index + 1).filter(item => item.type === entity.type).length;
  return `${kind} ${ordinal}`;
}

export function ModelSummaryView({ result,part }: { result: ModelSummary;part?:Readonly<CadPartDocument>|null }) {
  const { bounds, featureCount } = result;
  const mm=part?mmPerUnit[part.units]:1;
  const material=materialOf(part);
  const volume=result.volume*mm**3;
  const sizeX = (bounds.max[0] - bounds.min[0])*mm;
  const sizeY = (bounds.max[1] - bounds.min[1])*mm;
  const sizeZ = (bounds.max[2] - bounds.min[2])*mm;
  const maxSize = Math.max(sizeX, sizeY, sizeZ);
  return <>
    <section className="live-measure-section" data-measure-section="body">
      <h4>Тело · габариты и объём</h4>
      <MeasureRow metric="extent-x" label="Размер по X" value={sizeX} unit="мм" />
      <MeasureRow metric="extent-y" label="Размер по Y" value={sizeY} unit="мм" />
      <MeasureRow metric="extent-z" label="Размер по Z" value={sizeZ} unit="мм" />
      <MeasureRow metric="overall-size" label="Габаритный размер"
        value={`${fmt(sizeX)} × ${fmt(sizeY)} × ${fmt(sizeZ)}`} unit="мм" />
      <MeasureRow metric="max-size" label="Наибольший размер" value={maxSize} unit="мм" />
      <MeasureRow metric="volume" label="Объём" value={volume} unit="мм³" />
      {material&&<>
        <MeasureRow metric="material" label="Материал" value={material.name}/>
        <MeasureRow metric="density" label="Плотность" value={material.density} unit="г/см³"/>
        <MeasureRow metric="mass" label="Масса" value={volume*material.density/1000} unit="г"/>
      </>}
      {result.centerOfMass && <>
        <h4>Центр масс · однородный материал</h4>
        {result.centerOfMass.map((value,i)=><MeasureRow key={i} metric={'center-'+'xyz'[i]}
          label={'XYZ'[i]} value={value*mm} unit="мм"/>)}
      </>}
      <MeasureRow metric="feature-count" label="Элементов построения" value={featureCount} unit="шт." />
    </section>
    <p className="live-measure-hint">
      Значения рассчитаны по B-Rep OpenCascade текущего документа. Измерение не изменяет модель и историю.
    </p>
  </>;
}

export function SketchMeasurementsView({ result, sketch, activePicks }: {
  result: CadSketchEntitiesResult;
  sketch: Readonly<CadSketch> | null;
  activePicks: readonly string[];
}) {
  const showProfileArea = result.profileArea !== undefined
    && !(result.entities.length === 1 && result.entities[0].entityType === 'circle');
  return <>
    <div className="live-measure-selection" data-measure-picks={activePicks.join('|')}>
      {activePicks.length > 0
        ? <>Выбрано: {activePicks.map(id => (
          <span key={id} data-picked-entity={id}>{entityLabel(sketch, id)}</span>
        ))}</>
        : 'Элемент эскиза не выбран'}
    </div>
    {result.entities.map(item => (
      <section className="live-measure-section" key={item.entityId}
        data-measure-entity={item.entityId} data-measure-entity-type={item.entityType}>
        <h4>{entityLabel(sketch, item.entityId)}</h4>
        <EntityRows item={item} />
      </section>
    ))}
    {result.pair && (
      <section className="live-measure-section" data-measure-section="pair">
        <h4>{entityLabel(sketch, result.pair.entityIds[0])} ↔ {entityLabel(sketch, result.pair.entityIds[1])}</h4>
        <MeasureRow metric="pair-distance" label="Расстояние" value={result.pair.minDistance} unit="мм" />
        {result.pair.angleDegrees !== undefined && (
          <MeasureRow metric="pair-angle" label="Угол между прямыми" value={result.pair.angleDegrees} unit="°" />
        )}
      </section>
    )}
    {showProfileArea && result.profileArea !== undefined && (
      <section className="live-measure-section" data-measure-section="profile">
        <h4>Замкнутый контур эскиза</h4>
        <MeasureRow metric="profile-area" label="Площадь контура" value={result.profileArea} unit="мм²" />
      </section>
    )}
    {result.entities.length === 0 && (
      <p className="live-measure-hint">
        Нажмите элемент эскиза в области 2D: отрезок, окружность или дугу. Для расстояния и угла выберите второй элемент; третий элемент начнёт новое измерение.
      </p>
    )}
    {result.entities.length === 1 && !result.pair && (
      <p className="live-measure-hint">Выберите второй элемент эскиза, чтобы измерить расстояние и угол между прямыми.</p>
    )}
  </>;
}

export function sketchHasMeasurement(result: CadSketchEntitiesResult): boolean {
  return result.entities.length > 0 || result.profileArea !== undefined;
}
