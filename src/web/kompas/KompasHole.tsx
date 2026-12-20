import React from 'react';
import type { ParameterPanelProps } from '../ParameterPanelTypes';
import { holeWizard, type HoleState } from '../fusion/HoleWizard';
import { action } from '../fusion/liveActions';
import { HoleFields, cutError } from './HoleFields';
import { KIcon } from './KompasIcon';
import './kompas-hole.css';

interface Props {
  state: HoleState;
  panel: ParameterPanelProps;
  close(): void;
}

const steps = {idle:'', support:'Опорная грань', circle:'Центр и диаметр', finish:'Окружность', cut:'Параметры отверстия', complete:'Готово'};

export function KompasHole({state, panel:p, close}: Props) {
  const {stage, variant, holeDiameter} = state;
  const command = p.activeCommand;
  const input = p.circleInput;
  const center = input.phase === 'awaiting-center';
  const [busy, setBusy] = React.useState(false);
  const atCut = stage === 'cut' && command === 'part.cutExtrude';
  const ready = action('part.cutExtrude');
  React.useEffect(() => {
    if (stage === 'circle' && !command) holeWizard.beginCircle();
    if (stage === 'cut' && !command && ready?.enabled && !state.holeError && !state.sawCutCommand)
      holeWizard.beginCut();
  }, [stage, command, ready?.enabled, state.holeError, state.sawCutCommand]);
  const face = p.requiresFaceSelection && p.selectedPick?.kind === 'face';
  const error = atCut ? cutError(state, p.extrude)
    : stage === 'circle' ? input.error : state.holeError;
  const blocked = stage === 'support' ? !face
    : stage === 'circle' ? command !== 'sketch.circle' || !input.canCommit
    : stage === 'finish' ? !!command || !holeDiameter
    : stage === 'cut' ? !atCut : false;
  const label = stage === 'support' ? 'Подтвердить грань'
    : stage === 'circle' ? center ? 'Задать центр' : 'Применить диаметр'
    : stage === 'finish' ? 'Завершить эскиз'
    : stage === 'cut' ? 'Создать отверстие' : 'Готово';
  const apply = async () => {
    if (busy || error || blocked) return;
    setBusy(true);
    try {
      if (stage === 'support') await p.onCreateSketch();
      else if (stage === 'circle') {
        // The displayed default is also meaningful when equal to the previous hole.
        if (center && !input.diameterLocked) input.change('diameter', input.fields.diameter.text);
        await input.enter(center ? 'x' : 'diameter');
      }
      else if (stage === 'finish') holeWizard.finishSketch();
      else if (stage === 'cut') await p.onCut();
      else close();
    } finally { setBusy(false); }
  };
  return <section className="k-hole" role="region" aria-label="Мастер отверстия"
      data-hole-stage={stage} data-hole-kind={variant.kind}>
    <header><KIcon name="hole" size={19} /><strong>{steps[stage]}</strong>
      <button type="button" disabled={busy} onClick={close} aria-label="Закрыть мастер отверстия">×</button>
    </header>
    <div>
      {stage === 'support' && <p>{face ? 'Плоская грань выбрана' : 'Укажите на модели плоскую грань, с которой начинается отверстие.'}</p>}
      {stage === 'circle' && <>
        <p>{center ? 'Укажите центр на грани или введите координаты.' : 'Укажите вторую точку или введите диаметр.'}</p>
        {(['x','y','diameter'] as const).map(key => {
          if (!center && key !== 'diameter') return null;
          const name = key === 'diameter' ? 'Диаметр' : 'Центр ' + key.toUpperCase();
          return <label key={key}><span>{name}, мм</span>
            <input inputMode="decimal" aria-label={name} value={input.fields[key].text}
              onChange={e => input.change(key,e.target.value)}
              onKeyDown={e => { if(e.key==='Enter'){e.preventDefault(); e.stopPropagation(); void apply();} }} />
          </label>;
        })}
        {!center && <button type="button" className="k-hole-reset" onClick={input.cancelDraft}>Изменить центр</button>}
      </>}
      {holeDiameter && <p>Отверстие Ø{Number(holeDiameter.toFixed(4))} мм</p>}
      {(stage === 'finish' || stage === 'cut') && <HoleFields state={state} cut={atCut?p.extrude:undefined} />}
      {stage === 'cut' && !command && !ready?.enabled && <p>{ready?.disabledReason}</p>}
      {stage === 'complete' && <p role="status">Отверстие добавлено в дерево модели.</p>}
      {error && <p role="alert">{error}</p>}
    </div>
    <footer><button type="button" disabled={busy || !!error || blocked} onClick={() => void apply()}>{label}</button></footer>
  </section>;
}
