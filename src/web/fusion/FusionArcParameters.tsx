import React, { useLayoutEffect, useRef } from 'react';
import type { SketchArcField, SketchArcNumericInput } from '../SketchArcNumericInput';
import { focusCadEditor } from '../CadKeyboardHandler';

/** Presentation of the shared Arc draft; all geometry stays in useSketchArcTool. */
export function useFusionArcPresentation(input: SketchArcNumericInput, onCancel: () => void,
  frame: React.RefObject<HTMLElement>) {
  const radius = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (!input.focusRevision || !radius.current) return;
    radius.current.focus();
    radius.current.setSelectionRange(radius.current.value.length, radius.current.value.length);
  }, [input.focusRevision]);
  const submit = async () => {
    if (!input.canCommit || input.committing) return;
    focusCadEditor(radius.current ?? frame.current);
    await input.enter();
  };
  const cancel = () => {
    focusCadEditor(radius.current ?? frame.current);
    onCancel();
  };
  return {
    content: <FusionArcFields input={input} radius={radius} />,
    submit, cancel, valid: input.canCommit && !input.committing,
  };
}

function FusionArcFields({ input, radius }: {
  input: SketchArcNumericInput;
  radius: React.RefObject<HTMLInputElement>;
}) {
  const pointLabel = input.phase === 'awaiting-center' ? 'Центр' : input.phase === 'awaiting-start' ? 'Начало' : 'Конец';
  const fields: readonly SketchArcField[] = input.phase === 'awaiting-start' ? ['x', 'y', 'radius'] : ['x', 'y'];
  const prompt = input.phase === 'awaiting-center'
    ? 'Укажите центр дуги: точкой на эскизе или полями X/Y.'
    : input.phase === 'awaiting-start'
      ? 'Укажите начальную точку дуги; радиус можно задать полем.'
      : 'Укажите конечную точку дуги или нажмите ОК.';
  return <div className="live-arc-fields" data-testid="fusion-arc-parameters"
    data-radius-locked={String(input.radiusLocked)} data-arc-phase={input.phase}>
    {fields.map(field => {
      const value = input.fields[field], isRadius = field === 'radius';
      const label = isRadius ? 'Радиус' : `${pointLabel} ${field.toUpperCase()}`;
      return <label key={field} className="live-param-row">
        <span>{label}</span><div>
          <input ref={isRadius ? radius : undefined} type="text" inputMode="decimal" autoComplete="off"
            spellCheck={false} aria-label={isRadius ? 'Радиус, мм' : `${label}, мм`} aria-invalid={value.invalid}
            value={value.text} disabled={input.committing} data-arc-field={field}
            onFocus={event => event.currentTarget.select()}
            onInput={event => input.change(field, event.currentTarget.value)}
            onKeyDown={event => {
              if (event.key !== 'Enter') return;
              if (event.nativeEvent.isComposing) { event.stopPropagation(); return; }
              if (event.ctrlKey || event.metaKey || event.altKey) return;
              event.preventDefault(); event.stopPropagation();
              if (!isRadius) focusCadEditor(event.currentTarget);
              void input.enter(field);
            }} />
          <small>мм</small>
          {isRadius && <button type="button" className="live-param-lock"
            disabled={!value.edited || input.committing} aria-pressed={input.radiusLocked}
            aria-label="Снять фиксацию радиуса" title="Снять фиксацию радиуса"
            onClick={() => input.unlockRadius()}>
            <svg width="13" height="15" viewBox="0 0 13 15" aria-hidden="true">
              <rect x="3" y="7" width="8" height="7" rx="1"
                fill={input.radiusLocked ? '#d5a400' : 'none'} stroke="currentColor" />
              <path d={input.radiusLocked ? 'M5 7V4a2 2 0 0 1 4 0v3' : 'M5 7V4a2 2 0 0 1 4 0'}
                fill="none" stroke="currentColor" />
            </svg>
          </button>}
        </div>
      </label>;
    })}
    {input.phase === 'awaiting-end' && <label className="live-param-row">
      <span>Угол дуги</span><div>
        <input type="text" readOnly tabIndex={-1} aria-label="Угол дуги, °" data-arc-field="sweep" value={input.sweepText} />
        <small>°</small>
      </div>
    </label>}
    {input.error ? <p role="alert" className="live-param-error">{input.error}</p>
      : <p className="live-param-note">{prompt}</p>}
  </div>;
}
