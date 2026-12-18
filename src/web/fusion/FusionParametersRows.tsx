import React from 'react';
import type { FusionParameterModel, FusionParameterRow } from './FusionParametersModel';

export interface FusionParameterRowState {
  row: FusionParameterRow;
  text: string;
  parsed: number;
  error: string | null;
  dirty: boolean;
}

interface Props {
  model: FusionParameterModel;
  rowStates: readonly FusionParameterRowState[];
  working: boolean;
  firstInput: React.RefObject<HTMLInputElement>;
  onChange(dimensionId: string, value: string): void;
  onCommit(row: FusionParameterRow): void;
}

/** Inline error/status/hint messages of the Parameters dialog. */
export function FusionParametersMessages({ error, working, statusNote }: {
  error: string | null;
  working: boolean;
  statusNote: string | null;
}) {
  return <>
    {error && <p id="fusion-parameters-error" role="alert" className="live-fusion-parameters-error" data-parameters-error>{error}</p>}
    {!error && (working || statusNote) && (
      <p role="status" className="live-fusion-parameters-status" data-parameters-message="true">
        {working ? 'Перестроение…' : statusNote}
      </p>
    )}
    <p className="live-fusion-parameters-hint">
      Показаны управляющие размеры документа. Изменения применяются через ядро ASA-CAD и перестраивают модель.
      Переменные и выражения пока не поддерживаются.
    </p>
  </>;
}

/** Apply/OK/Cancel footer of the Parameters dialog. */
export function FusionParametersFooter({ count, working, invalid, canApply, onApply, onOk, onCancel }: {
  count: number;
  working: boolean;
  invalid: boolean;
  canApply: boolean;
  onApply(): void;
  onOk(): void;
  onCancel(): void;
}) {
  return <footer>
    <small>{count > 0 ? `Размеров: ${count}` : 'Нет размеров'}</small>
    <button type="button" data-parameters-apply disabled={working || invalid || !canApply}
      onClick={onApply}>Применить</button>
    <button type="button" className="live-commit" data-parameters-ok disabled={working || invalid}
      onClick={onOk}>ОК</button>
    <button type="button" data-parameters-cancel disabled={working} onClick={onCancel}>Отмена</button>
  </footer>;
}

/** Groups and driving-dimension rows of the Parameters dialog. */
export function FusionParametersRows({ model, rowStates, working, firstInput, onChange, onCommit }: Props) {
  if (model.groups.length === 0) {
    return <div className="live-fusion-parameters-empty" role="status" data-parameters-empty="true">
      В детали пока нет управляющих размеров. Создайте эскиз с размерами (например, прямоугольник или окружность),
      чтобы изменять их здесь.
    </div>;
  }
  const stateById = new Map(rowStates.map((state) => [state.row.dimensionId, state]));
  const firstId = model.rows[0]?.dimensionId;
  return <>
    {model.groups.map((group) => (
      <section className="live-fusion-parameters-group" key={group.sketchId || 'unowned'} data-parameter-group={group.sketchId || 'unowned'}>
        <h4><span>{group.sketchName}</span>{group.sketchSupport && <small>{group.sketchSupport}</small>}</h4>
        {group.rows.map((row) => {
          const state = stateById.get(row.dimensionId)!;
          const first = firstId === row.dimensionId;
          return <div className="live-fusion-parameters-row" key={row.dimensionId} data-parameter-row={row.dimensionId}
            data-parameter-type={row.type} data-parameter-unit={row.unit} data-parameter-label={row.label}
            data-parameter-dirty={state.dirty ? 'true' : 'false'}>
            <div className="live-fusion-parameters-label">
              <span>{row.label}</span>
              <small>{row.typeLabel}</small>
            </div>
            <div className="live-fusion-parameters-field">
              <input ref={first ? firstInput : undefined} type="text" inputMode="decimal" autoComplete="off" spellCheck={false}
                aria-label={`Значение: ${row.label} (${row.sketchName})`} aria-invalid={state.error ? 'true' : 'false'}
                aria-describedby={state.error ? 'fusion-parameters-error' : undefined}
                data-parameter-input={row.dimensionId} data-dimension-id={row.dimensionId}
                value={state.text} disabled={working}
                onChange={(event) => onChange(row.dimensionId, event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' || event.nativeEvent.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;
                  event.preventDefault();
                  event.stopPropagation();
                  onCommit(row);
                }} />
              <small>{row.unit}</small>
            </div>
          </div>;
        })}
      </section>
    ))}
  </>;
}
