import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { CadRevolveAxis } from '../../contracts/commands';
import type { CadDocument, CadPartDocument, CadSketch } from '../../contracts/document';
import type { CadSketchEntityId } from '../../contracts/ids';
import { focusCadEditor } from '../CadKeyboardHandler';
import { action } from './liveActions';
import {
  FUSION_REVOLVE_DEFAULT_ANGLE, closeFusionRevolve, commitFusionRevolve, getFusionRevolveStateFor,
  resetFusionRevolveForDocument, revolveStateError, setFusionRevolveAngle, setFusionRevolveAxis,
  setFusionRevolveOperation, setFusionRevolveReverse, subscribeFusionRevolve, syncFusionRevolveContext,
  type FusionRevolveOperation, type FusionRevolveWorkspace,
} from './FusionRevolve';
import './FusionRevolvePanel.css';

export interface FusionRevolvePanelProps {
  document: Readonly<CadDocument> | null;
  activeSketch?: Readonly<CadSketch> | null;
  activeCommand?: string | null;
  workspace?: FusionRevolveWorkspace;
}

function parseRevolveNumber(text: string): number | null {
  const trimmed = text.trim();
  if (!/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(trimmed)) return null;
  const value = Number(trimmed.replace(',', '.'));
  return Number.isFinite(value) ? value : null;
}

function formatNumber(value: number): string {
  return Number.isFinite(value) ? Number(value.toFixed(4)).toString() : '';
}

function axisValue(axis: CadRevolveAxis): string {
  return typeof axis === 'string' ? axis : `line:${axis.entityId}`;
}

function parseAxis(value: string): CadRevolveAxis {
  if (value === 'horizontal' || value === 'vertical') return value;
  if (value.startsWith('line:')) return { entityId: value.slice(5) as CadSketchEntityId };
  return 'horizontal';
}

export function FusionRevolvePanel(props: FusionRevolvePanelProps) {
  const { document: doc, activeSketch = null, activeCommand = null, workspace = 'solid' } = props;
  const state = useSyncExternalStore(
    subscribeFusionRevolve,
    () => getFusionRevolveStateFor(doc),
    () => getFusionRevolveStateFor(doc),
  );
  const [collapsed, setCollapsed] = useState(false);
  const [angleText, setAngleText] = useState(formatNumber(FUSION_REVOLVE_DEFAULT_ANGLE));
  const panel = useRef<HTMLElement | null>(null);
  const editorRoot = useRef<HTMLElement | null>(null);
  const firstField = useRef<HTMLInputElement | null>(null);
  const wasVisible = useRef(false);
  const docRef = useRef(doc);
  docRef.current = doc;
  const visible = state.open && !!doc && doc.kind === 'part' && workspace === 'solid' && !activeCommand && !activeSketch;
  const part = doc && doc.kind === 'part' ? doc as Readonly<CadPartDocument> : null;
  const sketch = part && state.sketchId ? part.sketches.find((item) => item.id === state.sketchId) ?? null : null;
  const lines = sketch ? sketch.entities.filter((entity) => entity.type === 'line') : [];
  const validationError = part ? revolveStateError(part, state) : null;
  const error = validationError ?? state.error;
  const valid = !validationError && !state.busy;
  const hasBody = Boolean(part?.bodies.length);

  useEffect(() => {
    syncFusionRevolveContext(doc, {
      activeCommand, workspace, activeSketchId: activeSketch?.id ?? null,
    });
  }, [doc, activeSketch?.id, activeCommand, workspace]);
  useEffect(() => () => { resetFusionRevolveForDocument(docRef.current); }, []);
  useEffect(() => { if (visible) setCollapsed(false); }, [visible]);

  useLayoutEffect(() => {
    if (visible) {
      if (!editorRoot.current || !editorRoot.current.isConnected) {
        editorRoot.current = panel.current?.closest<HTMLElement>('.cad-app') ?? null;
      }
      if (!wasVisible.current) {
        wasVisible.current = true;
        setAngleText(formatNumber(state.angle));
        firstField.current?.focus();
        firstField.current?.select();
      }
    }
    return () => {
      if (wasVisible.current) {
        wasVisible.current = false;
        focusCadEditor(editorRoot.current);
      }
    };
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if ((event.target as Element | null)?.closest?.('.live-menu,.live-marking,.live-hole-wizard,.live-sketch-menu')) return;
      event.preventDefault();
      event.stopPropagation();
      if (state.busy) return;
      focusCadEditor(panel.current);
      closeFusionRevolve(docRef.current);
    };
    document.addEventListener('keydown', key, true);
    return () => document.removeEventListener('keydown', key, true);
  }, [visible, state.busy]);

  if (!visible) return null;
  const commandId = state.operation === 'cut' ? 'part.cutRevolve' : 'part.revolve';
  const title = action(commandId)?.label || (state.operation === 'cut' ? 'Вырезать вращением' : 'Элемент вращения');
  const cancel = () => {
    if (state.busy) return;
    focusCadEditor(panel.current);
    closeFusionRevolve(docRef.current);
  };
  const submit = () => {
    if (!valid) return;
    focusCadEditor(panel.current);
    void commitFusionRevolve(docRef.current);
  };
  const changeAngle = (value: string) => {
    if (state.busy) return;
    setAngleText(value);
    const parsed = parseRevolveNumber(value);
    setFusionRevolveAngle(docRef.current, parsed ?? Number.NaN);
  };
  const changeOperation = (operation: FusionRevolveOperation) => {
    if (state.busy) return;
    setFusionRevolveOperation(docRef.current, operation);
    setAngleText(formatNumber(state.angle));
  };
  const note = state.operation === 'cut'
    ? 'Контур вращается вокруг выбранной оси и вычитается из существующего тела.'
    : 'Профиль вращается вокруг выбранной оси. В существующей детали результат объединяется с телом.';
  return <section ref={panel} className="live-parameters live-revolve-parameters" role="dialog" aria-label={title}
    data-command={commandId} data-testid="fusion-revolve-panel" data-revolve-operation={state.operation}
    data-revolve-profile-id={state.sketchId ?? ''}
    onKeyDown={event => {
      if (event.key === 'Enter' && (event.target as Element).matches('input') && !event.defaultPrevented) {
        event.preventDefault();
        event.stopPropagation();
        submit();
      }
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); cancel(); }
    }}>
    <header style={{ cursor: 'default' }}>
      <button type="button" aria-label={collapsed ? 'Развернуть параметры' : 'Свернуть параметры'}
        aria-expanded={!collapsed} onClick={() => setCollapsed(value => !value)}>{collapsed ? '+' : '−'}</button>
      <strong>{title}</strong>
      <button type="button" aria-label="Отменить команду" onClick={cancel}>×</button>
    </header>
    {!collapsed && <>
      <div className="live-param-body">
        <label className="live-param-row">
          <span>Операция</span>
          <div>
            <select aria-label="Операция" value={state.operation} disabled={state.busy}
              data-revolve-operation-select
              onChange={event => changeOperation(event.currentTarget.value === 'cut' ? 'cut' : 'add')}>
              <option value="add">Новое тело</option>
              <option value="cut" disabled={!hasBody}>Вырезание</option>
            </select>
          </div>
        </label>
        <div className="live-param-row">
          <span>Профиль</span>
          <div>
            <span className="live-revolve-profile" data-testid="revolve-profile"
              data-revolve-profile-id={state.sketchId ?? ''}>{sketch?.name ?? '—'}</span>
          </div>
        </div>
        <label className="live-param-row">
          <span>Ось вращения</span>
          <div>
            <select aria-label="Ось вращения" value={axisValue(state.axis)} disabled={state.busy}
              data-revolve-axis-select
              onChange={event => setFusionRevolveAxis(docRef.current, parseAxis(event.currentTarget.value))}>
              <option value="horizontal">Горизонтальная ось</option>
              <option value="vertical">Вертикальная ось</option>
              {lines.map((line, index) => (
                <option key={line.id} value={`line:${line.id}`}>{`Отрезок ${index + 1}`}</option>
              ))}
            </select>
          </div>
        </label>
        <label className="live-param-row">
          <span>Угол</span>
          <div>
            <input ref={firstField} type="text" inputMode="decimal" autoComplete="off" spellCheck={false}
              aria-label="Угол" aria-invalid={!validationError ? false : true}
              value={angleText} disabled={state.busy} data-revolve-field="angle"
              onFocus={event => event.currentTarget.select()}
              onInput={event => changeAngle(event.currentTarget.value)} />
            <small>°</small>
          </div>
        </label>
        <div className="live-param-row">
          <span>Направление</span>
          <div className="live-revolve-direction" role="group" aria-label="Направление вращения">
            <button type="button" data-revolve-direction="forward" aria-pressed={!state.reverse}
              disabled={state.busy} onClick={() => setFusionRevolveReverse(docRef.current, false)}>Прямое</button>
            <button type="button" data-revolve-direction="reverse" aria-pressed={state.reverse}
              disabled={state.busy} onClick={() => setFusionRevolveReverse(docRef.current, true)}>Обратное</button>
          </div>
        </div>
        {error ? <p role="alert" className="live-param-error" data-revolve-error="true">{error}</p>
          : <p className="live-param-note">{note}</p>}
      </div>
      <footer>
        <small>°</small>
        <button type="button" className="live-commit" disabled={!valid} onClick={submit}>{state.busy ? 'Расчёт…' : 'ОК'}</button>
        <button type="button" disabled={state.busy} onClick={cancel}>Отмена</button>
      </footer>
    </>}
  </section>;
}
