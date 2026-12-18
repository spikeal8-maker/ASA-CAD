import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { CadSketchOffsetSide } from '../../contracts/commands';
import type { CadPartDocument, CadSketch } from '../../contracts/document';
import type { CadSketchEntityId } from '../../contracts/ids';
import { focusCadEditor } from '../CadKeyboardHandler';
import {
  FUSION_OFFSET_DEFAULT_DISTANCE,
  closeFusionOffset,
  getFusionOffsetStateFor,
  resetFusionOffsetForDocument,
  setFusionOffsetDistance,
  setFusionOffsetSide,
  subscribeFusionOffset,
  syncFusionOffsetContext,
  type FusionOffsetEntityType,
  type FusionOffsetWorkspace,
} from './FusionOffset';
import { commitFusionOffset } from './FusionOffsetCommit';
import './FusionOffsetPanel.css';

export interface FusionOffsetPanelProps {
  document: Readonly<CadPartDocument> | null;
  activeSketch: Readonly<CadSketch> | null;
  selectedSketchEntityId: string | null;
  activeCommand?: string | null;
  workspace?: FusionOffsetWorkspace;
}

function parseOffsetNumber(text: string): number | null {
  const trimmed = text.trim();
  if (!/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(trimmed)) return null;
  const value = Number(trimmed.replace(',', '.'));
  return Number.isFinite(value) ? value : null;
}

function formatNumber(value: number): string {
  return Number.isFinite(value) ? Number(value.toFixed(4)).toString() : '';
}

function sourceLabel(sketch: Readonly<CadSketch> | null, entityId: string | null): string {
  if (!sketch || !entityId) return '—';
  const index = sketch.entities.findIndex(entity => entity.id === entityId);
  if (index < 0) return '—';
  const entity = sketch.entities[index];
  const kind = entity.type === 'line' ? 'Отрезок' : entity.type === 'circle' ? 'Окружность' : 'Дуга';
  const ordinal = sketch.entities.slice(0, index + 1).filter(item => item.type === entity.type).length;
  return `${kind} ${ordinal}`;
}

function sideOptions(entityType: FusionOffsetEntityType | null): ReadonlyArray<{ side: CadSketchOffsetSide; label: string }> {
  if (entityType === 'line') {
    return [{ side: 'left', label: 'Слева' }, { side: 'right', label: 'Справа' }];
  }
  return [{ side: 'outside', label: 'Снаружи' }, { side: 'inside', label: 'Внутри' }];
}

export function FusionOffsetPanel(props: FusionOffsetPanelProps) {
  const { document: doc, activeSketch, selectedSketchEntityId, activeCommand = null, workspace = 'sketch' } = props;
  const state = useSyncExternalStore(
    subscribeFusionOffset,
    () => getFusionOffsetStateFor(doc),
    () => getFusionOffsetStateFor(doc),
  );
  const [collapsed, setCollapsed] = useState(false);
  const [text, setText] = useState(formatNumber(FUSION_OFFSET_DEFAULT_DISTANCE));
  const panel = useRef<HTMLElement | null>(null);
  const editorRoot = useRef<HTMLElement | null>(null);
  const firstField = useRef<HTMLInputElement | null>(null);
  const wasVisible = useRef(false);
  const docRef = useRef(doc);
  docRef.current = doc;
  const visible = state.open && !!doc && doc.kind === 'part' && workspace === 'sketch' &&
    activeSketch?.id === state.sketchId && !activeCommand;

  useEffect(() => {
    syncFusionOffsetContext(doc, {
      workspace,
      activeSketchId: activeSketch?.id ?? null,
      selectedEntityId: selectedSketchEntityId as CadSketchEntityId | null,
      activeCommand,
    });
  }, [doc, activeSketch?.id, selectedSketchEntityId, activeCommand, workspace]);
  useEffect(() => () => { resetFusionOffsetForDocument(docRef.current); }, []);
  useEffect(() => { if (visible) setCollapsed(false); }, [visible]);

  useLayoutEffect(() => {
    if (visible) {
      if (!editorRoot.current || !editorRoot.current.isConnected) {
        editorRoot.current = panel.current?.closest<HTMLElement>('.cad-app') ?? null;
      }
      if (!wasVisible.current) {
        wasVisible.current = true;
        setText(formatNumber(state.distance));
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
      closeFusionOffset(docRef.current);
    };
    document.addEventListener('keydown', key, true);
    return () => document.removeEventListener('keydown', key, true);
  }, [visible, state.busy]);

  if (!visible) return null;
  const valid = !state.error && state.preview !== null && !state.busy;
  const cancel = () => {
    if (state.busy) return;
    focusCadEditor(panel.current);
    closeFusionOffset(docRef.current);
  };
  const submit = () => {
    if (!valid || state.busy) return;
    focusCadEditor(panel.current);
    void commitFusionOffset(docRef.current);
  };
  const change = (value: string) => {
    if (state.busy) return;
    setText(value);
    const parsed = parseOffsetNumber(value);
    setFusionOffsetDistance(docRef.current, parsed ?? Number.NaN);
  };
  const title = 'Смещение';
  const note = state.entityType === 'line'
    ? 'Параллельный отрезок на заданном расстоянии. «Слева» — по нормали слева от направления исходного отрезка.'
    : state.entityType === 'circle'
      ? 'Концентрическая окружность: «Снаружи» увеличивает радиус, «Внутри» уменьшает его.'
      : 'Концентрическая дуга с тем же центром и угловым интервалом.';
  return <section ref={panel} className="live-parameters live-offset-parameters" role="dialog" aria-label={title}
    data-command="sketch.offset" data-testid="fusion-offset-panel" data-offset-entity-type={state.entityType ?? ''}
    data-offset-side={state.side ?? ''} data-offset-valid={valid ? 'true' : 'false'}
    onKeyDown={event => {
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
          <span>Объект</span>
          <div>
            <span className="live-offset-source" data-testid="offset-source"
              data-source-entity-id={state.entityId ?? ''} data-source-entity-type={state.entityType ?? ''}>
              {sourceLabel(activeSketch, state.entityId)}
            </span>
          </div>
        </label>
        <label className="live-param-row">
          <span>Расстояние</span>
          <div>
            <input ref={firstField} type="text" inputMode="decimal" autoComplete="off" spellCheck={false}
              aria-label="Расстояние" aria-invalid={!!state.error} value={text} disabled={state.busy}
              data-offset-field="distance" onFocus={event => event.currentTarget.select()}
              onInput={event => change(event.currentTarget.value)}
              onKeyDown={event => {
                if (event.key !== 'Enter') return;
                event.stopPropagation();
                if (event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
                event.preventDefault();
                submit();
              }} />
            <small>мм</small>
          </div>
        </label>
        {state.entityType && <div className="live-param-row">
          <span>Сторона</span>
          <div className="live-offset-side" role="group" aria-label="Сторона смещения">
            {sideOptions(state.entityType).map(option => (
              <button key={option.side} type="button" data-offset-side-option={option.side}
                aria-pressed={state.side === option.side} disabled={state.busy}
                onClick={() => setFusionOffsetSide(docRef.current, option.side)}>{option.label}</button>
            ))}
          </div>
        </div>}
        {state.error ? <p role="alert" className="live-param-error" data-offset-error="true">{state.error}</p>
          : <p className="live-param-note">{note}</p>}
      </div>
      <footer>
        <small>мм</small>
        <button type="button" className="live-commit" disabled={!valid} onClick={submit}>{state.busy ? 'Расчёт…' : 'ОК'}</button>
        <button type="button" disabled={state.busy} onClick={cancel}>Отмена</button>
      </footer>
    </>}
  </section>;
}
