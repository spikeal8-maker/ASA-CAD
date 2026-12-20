import React from 'react';
import type { ParameterPanelProps } from '../ParameterPanel';
import { holeWizard, type HoleState } from '../fusion/HoleWizard';
import { holeVariantError, type HoleVariantKind } from '../fusion/HoleVariants';

type Params = ParameterPanelProps['extrude'];

export function cutError(state: HoleState, x: Params) {
  if (x.profileId !== state.holeSketchId) return 'Выберите эскиз отверстия.';
  if (!state.holeDiameter) return 'Для отверстия нужна одна окружность.';
  return holeVariantError(state.variant, state.holeDiameter, {
    requireCircle: true, blindDistance: x.cutEnd === 'blind' ? x.cutDistance : undefined,
  }) ?? x.cutValidationError;
}

function NumberField({ name, value, update, unit = 'мм' }: {
  name: string; value: number; update(value: number): void; unit?: string;
}) {
  return <label><span>{name}, {unit}</span>
    <input aria-label={name} type="number" step="any" inputMode="decimal"
      value={Number.isFinite(value) ? value : ''} onChange={e => update(e.target.valueAsNumber)} />
  </label>;
}

export function HoleFields({ state, cut }: { state: HoleState; cut?: Params }) {
  const variant = state.variant;
  const number = (name: string, key: Exclude<keyof typeof variant, 'kind'>, unit?: string) =>
    <NumberField name={name} value={variant[key]} unit={unit}
      update={n => { holeWizard.setHoleField(key, n); cut?.clearCutError(); }} />;
  return <>
    <label><span>Тип отверстия</span>
      <select aria-label="Тип отверстия" value={variant.kind} onChange={e => {
        holeWizard.setHoleKind(e.target.value as HoleVariantKind);
        cut?.clearCutError();
      }}>
        <option value="simple">Простое</option>
        <option value="counterbore">С цековкой</option>
        <option value="countersink">С зенковкой</option>
      </select>
    </label>
    {variant.kind === 'counterbore' && <>
      {number('Диаметр цековки', 'counterboreDiameter')}
      {number('Глубина цековки', 'counterboreDepth')}
    </>}
    {variant.kind === 'countersink' && <>
      {number('Диаметр зенковки', 'countersinkDiameter')}
      {number('Угол зенковки', 'countersinkAngle', '°')}
    </>}
    {cut && <>
      <label><span>Способ</span>
        <select aria-label="Способ" value={cut.cutEnd} onChange={e => cut.setCutEnd(e.target.value as Params['cutEnd'])}>
          <option value="through-all">Через всё</option><option value="blind">На глубину</option>
        </select>
      </label>
      {cut.cutEnd === 'blind' && <NumberField name="Глубина отверстия" value={cut.cutDistance} update={cut.setCutDistance} />}
    </>}
  </>;
}
