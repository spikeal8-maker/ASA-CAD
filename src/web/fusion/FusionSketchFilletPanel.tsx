import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { CadDocument, CadSketch } from '../../contracts/document';
import { focusCadEditor } from '../CadKeyboardHandler';
import {
  FUSION_SKETCH_FILLET_DEFAULT_RADIUS, closeFusionSketchFillet, getFusionSketchFilletStateFor,
  resetFusionSketchFilletForDocument, setFusionSketchFilletRadius, subscribeFusionSketchFillet,
  syncFusionSketchFilletContext, type FusionSketchFilletWorkspace,
} from './FusionSketchFillet';
import { commitFusionSketchFillet } from './FusionSketchFilletCommit';
import './FusionSketchFilletPanel.css';

export interface FusionSketchFilletPanelProps {
  document: Readonly<CadDocument> | null;
  activeSketch: Readonly<CadSketch> | null;
  activeCommand?: string | null;
  workspace?: FusionSketchFilletWorkspace;
}

function parseRadius(text: string): number | null {
  const trimmed = text.trim();
  if (!/^[+]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(trimmed)) return null;
  const value = Number(trimmed.replace(',', '.'));
  return Number.isFinite(value) ? value : null;
}

function formatNumber(value: number): string {
  return Number.isFinite(value) ? Number(value.toFixed(4)).toString() : '';
}

function lineLabel(sketch: Readonly<CadSketch> | null, entityId: string | null): string {
  if (!sketch || !entityId) return '—';
  const index = sketch.entities.findIndex(entity => entity.id === entityId);
  if (index < 0) return '—';
  const type=sketch.entities[index].type;
  const ordinal = sketch.entities.slice(0, index + 1).filter(item => item.type === type).length;
  return (type==='arc'?'Дуга ':'Отрезок ')+ordinal;
}

export function FusionSketchFilletPanel(props: FusionSketchFilletPanelProps) {
  const { document: doc, activeSketch, activeCommand = null, workspace = 'sketch' } = props;
  const state = useSyncExternalStore(
    subscribeFusionSketchFillet,
    () => getFusionSketchFilletStateFor(doc),
    () => getFusionSketchFilletStateFor(doc),
  );
  const [collapsed, setCollapsed] = useState(false);
  const [text, setText] = useState(formatNumber(FUSION_SKETCH_FILLET_DEFAULT_RADIUS));
  const panel = useRef<HTMLElement | null>(null);
  const editorRoot = useRef<HTMLElement | null>(null);
  const firstField = useRef<HTMLInputElement | null>(null);
  const wasVisible = useRef(false);
  const docRef = useRef(doc);
  docRef.current = doc;
  const visible = state.open && !!doc && doc.kind === 'part' && workspace === 'sketch'
    && activeSketch?.id === state.sketchId && !activeCommand;

  useEffect(() => {
    syncFusionSketchFilletContext(doc, {
      workspace,
      activeSketchId: activeSketch?.id ?? null,
      activeCommand,
    });
  }, [doc, activeSketch?.id, activeCommand, workspace]);
  useEffect(() => () => { resetFusionSketchFilletForDocument(docRef.current); }, []);
  useEffect(() => { if (visible) setCollapsed(false); }, [visible]);

  useLayoutEffect(() => {
    if (visible) {
      if (!editorRoot.current || !editorRoot.current.isConnected) {
        editorRoot.current = panel.current?.closest<HTMLElement>('.cad-app') ?? null;
      }
      if (!wasVisible.current) {
        wasVisible.current = true;
        setText(formatNumber(state.radius));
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
      closeFusionSketchFillet(docRef.current);
    };
    document.addEventListener('keydown', key, true);
    return () => document.removeEventListener('keydown', key, true);
  }, [visible, state.busy]);

  if (!visible) return null;
  const valid = !state.error && state.preview !== null && !state.busy;
  const cancel = () => {
    if (state.busy) return;
    focusCadEditor(panel.current);
    closeFusionSketchFillet(docRef.current);
  };
  const submit = () => {
    if (!valid || state.busy) return;
    focusCadEditor(panel.current);
    void commitFusionSketchFillet(docRef.current);
  };
  const change = (value: string) => {
    if (state.busy) return;
    setText(value);
    const parsed = parseRadius(value);
    setFusionSketchFilletRadius(docRef.current, parsed ?? Number.NaN);
  };
  const title = 'Скругление эскиза';
  const bothPicked = !!state.firstEntityId && !!state.secondEntityId;
  return <section ref={panel} className="live-parameters live-fillet-parameters" role="dialog" aria-label={title}
    data-command="sketch.fillet" data-testid="fusion-sketch-fillet-panel"
    data-fillet-first={state.firstEntityId ?? ''} data-fillet-second={state.secondEntityId ?? ''}
    data-fillet-valid={valid ? 'true' : 'false'}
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
          <span>Радиус</span>
          <div>
            <input ref={firstField} type="text" inputMode="decimal" autoComplete="off" spellCheck={false}
              aria-label="Радиус" aria-invalid={!!state.error} value={text} disabled={state.busy}
              data-fillet-field="radius" onFocus={event => event.currentTarget.select()}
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
        <div className="live-fillet-selection">
          <span data-fillet-source="first">{lineLabel(activeSketch, state.firstEntityId)}</span>
          <span data-fillet-source="second">{lineLabel(activeSketch, state.secondEntityId)}</span>
        </div>
        {state.error ? <p role="alert" className="live-param-error" data-fillet-error="true">{state.error}</p>
          : <p className="live-param-note">{!state.firstEntityId
            ? 'Выберите два отрезка или дуги. Для смены радиуса укажите обе исходные кривые.'
            : !bothPicked
              ? 'Выберите вторую кривую, задайте радиус и нажмите ОК.'
              : 'Кривые будут обрезаны до точек касания.'}</p>}
      </div>
      <footer>
        <small>мм</small>
        <button type="button" className="live-commit" data-fillet-commit="true" disabled={!valid}
          onClick={submit}>{state.busy ? 'Расчёт…' : 'ОК'}</button>
        <button type="button" data-fillet-cancel="true" disabled={state.busy} onClick={cancel}>Отмена</button>
      </footer>
    </>}
  </section>;
}
