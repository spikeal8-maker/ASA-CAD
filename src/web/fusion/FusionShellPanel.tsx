import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { CadDocument } from '../../contracts/document';
import { focusCadEditor } from '../CadKeyboardHandler';
import { action } from './liveActions';
import {
  clearFusionShellPicks, closeFusionShell, commitFusionShell, getFusionShellStateFor,
  resetFusionShellForDocument, setFusionShellThickness, shellThicknessError, subscribeFusionShell,
  syncFusionShellContext, type FusionShellWorkspace,
} from './FusionShell';
import './FusionShellPanel.css';

interface Props {
  document: Readonly<CadDocument> | null;
  activeCommand?: string | null;
  workspace?: FusionShellWorkspace;
}

export function FusionShellPanel({ document: doc, activeCommand = null, workspace = 'solid' }: Props) {
  const state = useSyncExternalStore(
    subscribeFusionShell,
    () => getFusionShellStateFor(doc),
    () => getFusionShellStateFor(doc),
  );
  const [collapsed, setCollapsed] = useState(false);
  const panel = useRef<HTMLElement | null>(null);
  const editorRoot = useRef<HTMLElement | null>(null);
  const firstField = useRef<HTMLInputElement | null>(null);
  const wasVisible = useRef(false);
  const docRef = useRef(doc);
  docRef.current = doc;
  const visible = state.open && !!doc && doc.kind === 'part' && workspace === 'solid' && !activeCommand;
  const thicknessError = shellThicknessError(state.thickness);
  const error = thicknessError ?? state.error;

  useEffect(() => { syncFusionShellContext(doc, { activeCommand, workspace }); }, [doc, activeCommand, workspace]);
  useEffect(() => () => { resetFusionShellForDocument(docRef.current); }, []);
  useEffect(() => { if (visible) setCollapsed(false); }, [visible]);

  useLayoutEffect(() => {
    if (visible) {
      if (!editorRoot.current || !editorRoot.current.isConnected) {
        editorRoot.current = panel.current?.closest<HTMLElement>('.cad-app') ?? null;
      }
      if (!wasVisible.current) {
        wasVisible.current = true;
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
      closeFusionShell(docRef.current);
    };
    document.addEventListener('keydown', key, true);
    return () => document.removeEventListener('keydown', key, true);
  }, [visible, state.busy]);

  if (!visible) return null;
  const title = action('part.shell')?.label || 'Оболочка';
  const cancel = () => {
    if (state.busy) return;
    focusCadEditor(panel.current);
    closeFusionShell(docRef.current);
  };
  const submit = () => {
    if (thicknessError || state.busy) return;
    focusCadEditor(panel.current);
    void commitFusionShell(docRef.current);
  };
  return <section ref={panel} className="live-parameters live-shell-parameters" role="dialog" aria-label={title}
    data-command="part.shell" data-testid="fusion-shell-panel" data-shell-face-count={state.picks.length}
    onKeyDown={event => {
      if (event.key === 'Enter' && (event.target as Element).matches('input') && !event.defaultPrevented) {
        event.preventDefault(); event.stopPropagation(); submit();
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
          <span>Толщина</span>
          <div>
            <input ref={firstField} type="number" aria-label="Толщина" aria-invalid={!!thicknessError}
              min="0.01" step="any" data-shell-field="thickness"
              value={Number.isFinite(state.thickness) ? state.thickness : ''} disabled={state.busy}
              onChange={event => setFusionShellThickness(
                docRef.current, event.target.value === '' ? NaN : Number(event.target.value),
              )} />
            <small>мм</small>
          </div>
        </label>
        <p className="live-param-note" data-shell-hint="true">{state.picks.length === 0
          ? 'Выберите грани для удаления или нажмите ОК'
          : `Выбрано граней для удаления: ${state.picks.length}. Нажмите ОК, чтобы построить оболочку.`}</p>
        {state.picks.length > 0 && <button type="button" className="live-shell-clear" disabled={state.busy}
          onClick={() => clearFusionShellPicks(docRef.current)}>Очистить выбор</button>}
        {error && <p role="alert" className="live-param-error" data-shell-error="true">{error}</p>}
      </div>
      <footer>
        <small>мм</small>
        <button type="button" className="live-commit" disabled={!!thicknessError || state.busy} onClick={submit}>
          {state.busy ? 'Расчёт…' : 'ОК'}
        </button>
        <button type="button" disabled={state.busy} onClick={cancel}>Отмена</button>
      </footer>
    </>}
  </section>;
}
