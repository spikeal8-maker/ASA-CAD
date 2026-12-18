import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { CadDocument, CadPartDocument } from '../../contracts/document';
import { focusCadEditor } from '../CadKeyboardHandler';
import { action } from './liveActions';
import {
  buildFusionParameterModel, formatParameterInput, parameterValueError, parseParameterInput,
  type FusionParameterRow,
} from './FusionParametersModel';
import {
  closeFusionParameters, getFusionParametersHostFor, resetFusionParametersForDocument,
  subscribeFusionParameters, type FusionParametersHostSnapshot,
} from './FusionParametersStore';
import { commitParameterValue, commitParameterValues, parameterBatchError } from './FusionParametersCommit';
import {
  FusionParametersFooter, FusionParametersMessages, FusionParametersRows, type FusionParameterRowState,
} from './FusionParametersRows';
import { LiveIcon } from './LiveIcon';
import './FusionParametersPanel.css';

interface Props {
  document: Readonly<CadDocument> | null;
  workspace?: 'solid' | 'sketch';
  activeCommand?: string | null;
}

export function FusionParametersPanel({ document: doc, workspace = 'solid', activeCommand = null }: Props) {
  const snapshot = useSyncExternalStore(
    subscribeFusionParameters,
    () => getFusionParametersHostFor(doc),
    () => getFusionParametersHostFor(doc),
  );
  const docRef = useRef(doc);
  docRef.current = doc;
  useEffect(() => {
    if (activeCommand) resetFusionParametersForDocument(docRef.current);
  }, [activeCommand]);
  useEffect(() => () => { resetFusionParametersForDocument(docRef.current); }, []);
  if (!snapshot?.open) return null;
  const current = snapshot.app.getDocument();
  if (current.kind !== 'part') return null;
  const key = `${snapshot.registrationId}:${snapshot.documentEpoch}:${current.documentId}`;
  return <ParametersDialog key={key} host={snapshot} part={current} workspace={workspace} />;
}

function ParametersDialog({ host, part, workspace }: {
  host: FusionParametersHostSnapshot;
  part: Readonly<CadPartDocument>;
  workspace: 'solid' | 'sketch';
}) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const editorRoot = useRef<HTMLElement | null>(null);
  const firstInput = useRef<HTMLInputElement | null>(null);
  const busyRef = useRef(false);
  const actionsRef = useRef<{ working: boolean; cancel: () => void }>({ working: false, cancel: () => {} });

  const model = buildFusionParameterModel(part);
  const working = busy || host.state.mode === 'rebuilding' || host.state.recompute.status === 'running';

  const stateFor = (row: FusionParameterRow): FusionParameterRowState => {
    const hasDraft = Object.prototype.hasOwnProperty.call(drafts, row.dimensionId);
    const text = hasDraft ? drafts[row.dimensionId] : formatParameterInput(row.value);
    const parsed = parseParameterInput(text);
    return {
      row,
      text,
      parsed,
      error: parameterValueError(row.type, parsed),
      dirty: hasDraft && (Number.isNaN(parsed) || parsed !== row.value),
    };
  };
  const rowStates = model.rows.map(stateFor);
  const firstInvalid = rowStates.find((state) => state.error) ?? null;
  const pending = rowStates.filter((state) => state.dirty);
  const changedRows = pending.filter((state) => !state.error);
  const anyInvalid = firstInvalid !== null;
  const error = statusError ?? (firstInvalid ? `${firstInvalid.row.label}: ${firstInvalid.error}` : null);

  useLayoutEffect(() => {
    const node = panelRef.current;
    editorRoot.current = node?.closest<HTMLElement>('.cad-app') ?? null;
    if (firstInput.current) {
      firstInput.current.focus();
      firstInput.current.select();
    } else {
      node?.focus();
    }
    return () => { focusCadEditor(editorRoot.current); };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if ((event.target as Element | null)?.closest?.('.live-menu,.live-marking,.live-hole-wizard')) return;
      event.preventDefault();
      event.stopPropagation();
      if (actionsRef.current.working) return;
      actionsRef.current.cancel();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, []);

  function restoreEditorFocus(): void {
    focusCadEditor(editorRoot.current ?? panelRef.current);
  }

  function cancel(): void {
    if (busyRef.current || working) return;
    restoreEditorFocus();
    closeFusionParameters(host.app.getDocument());
  }

  function changeDraft(dimensionId: string, value: string): void {
    setStatusError(null);
    setStatusNote(null);
    setDrafts((previous) => ({ ...previous, [dimensionId]: value }));
  }

  async function commitRow(row: FusionParameterRow): Promise<boolean> {
    if (busyRef.current || working) return false;
    const current = stateFor(row);
    if (current.error) {
      setStatusError(`${row.label}: ${current.error}`);
      return false;
    }
    if (!current.dirty) return true;
    busyRef.current = true;
    setBusy(true);
    setStatusError(null);
    setStatusNote(null);
    try {
      const result = await commitParameterValue(host.app, row.dimensionId, current.parsed);
      if (!result.ok) {
        setStatusError(result.error ?? 'Не удалось изменить размер');
        return false;
      }
      setDrafts((previous) => {
        const next = { ...previous };
        delete next[row.dimensionId];
        return next;
      });
      if (result.changed) setStatusNote(`${row.label}: ${formatParameterInput(current.parsed)} ${row.unit}`);
      restoreEditorFocus();
      return true;
    } catch (caught) {
      setStatusError(caught instanceof Error ? caught.message : String(caught));
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function commitAll(closeAfter: boolean): Promise<void> {
    if (busyRef.current || working) return;
    if (anyInvalid) {
      if (firstInvalid) setStatusError(`${firstInvalid.row.label}: ${firstInvalid.error}`);
      return;
    }
    if (pending.length === 0) {
      if (closeAfter) {
        restoreEditorFocus();
        closeFusionParameters(host.app.getDocument());
      }
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setStatusError(null);
    setStatusNote(null);
    try {
      const result = await commitParameterValues(
        host.app,
        pending.map((item) => ({ dimensionId: item.row.dimensionId, value: item.parsed })),
      );
      if (result.applied.length > 0) {
        const appliedIds = new Set(result.applied.map((item) => item.dimensionId));
        setDrafts((previous) => {
          const next = { ...previous };
          for (const id of appliedIds) delete next[id];
          return next;
        });
      }
      if (!result.ok) {
        const failedRow = result.failed
          ? pending.find((item) => item.row.dimensionId === result.failed!.edit.dimensionId)?.row
          : null;
        setStatusError(parameterBatchError(
          result.applied.length,
          failedRow?.label ?? result.failed?.edit.dimensionId ?? 'Размер',
          result.failed?.error ?? 'Не удалось изменить размер',
        ));
        restoreEditorFocus();
        return;
      }
      if (closeAfter) {
        busyRef.current = false;
        setBusy(false);
        restoreEditorFocus();
        closeFusionParameters(host.app.getDocument());
        return;
      }
      const first = pending[0];
      setStatusNote(result.applied.length === 1
        ? `${first.row.label}: ${formatParameterInput(first.parsed)} ${first.row.unit}`
        : `Изменено размеров: ${result.applied.length}`);
      restoreEditorFocus();
    } catch (caught) {
      setStatusError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  actionsRef.current = { working: working || busy, cancel };
  const title = action('part.parameters')?.label || 'Параметры';
  const subtitle = workspace === 'sketch'
    ? 'Эскиз · управляющие размеры'
    : `Модель · эскизов ${model.sketchCount} · элементов ${model.featureCount}`;
  const status = error ? 'error' : working ? 'working' : model.rows.length > 0 ? 'ready' : 'empty';

  return <section ref={panelRef} tabIndex={-1} className="live-fusion-parameters" role="dialog" aria-label={title}
    data-testid="fusion-parameters-panel" data-command="part.parameters" data-parameters-workspace={workspace}
    data-parameters-status={status} data-parameters-count={model.rows.length} data-parameters-epoch={host.documentEpoch}>
    <header>
      <LiveIcon id="ChangeParameterCommand" size={27} />
      <div><strong>{title}</strong><small>{subtitle}</small></div>
      <button type="button" className="live-fusion-parameters-close" aria-label="Закрыть параметры" title="Закрыть параметры"
        data-parameters-close disabled={working} onClick={cancel}>×</button>
    </header>
    <div className="live-fusion-parameters-body">
      <FusionParametersRows model={model} rowStates={rowStates} working={working} firstInput={firstInput}
        onChange={changeDraft} onCommit={(row) => { void commitRow(row); }} />
      <FusionParametersMessages error={error} working={working} statusNote={statusNote} />
    </div>
    <FusionParametersFooter count={model.rows.length} working={working} invalid={anyInvalid}
      canApply={changedRows.length > 0} onApply={() => { void commitAll(false); }}
      onOk={() => { void commitAll(true); }} onCancel={cancel} />
  </section>;
}
