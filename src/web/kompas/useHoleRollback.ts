import { useLayoutEffect, useRef } from 'react';
import type { CadDocument } from '../../contracts/document';
import { getFusionMeasureHost } from '../fusion/FusionMeasureState';
import { holeWizard, type HoleState } from '../fusion/HoleWizard';
import { requestSketchWorkspaceExit } from '../fusion/sketchView';
import { kompasShell } from './kompasShellStore';

// Keep concurrent edits, committed features and replaced documents untouched.
// A pending hole adds one face reference and one empty or circular sketch.
function isDraft(before: CadDocument, now: Readonly<CadDocument>, id: string | null) {
  if (before.kind !== 'part' || now.kind !== 'part') return false;
  const { sketches, stableReferences } = now;
  const sketch = sketches[before.sketches.length];
  const reference = stableReferences[before.stableReferences.length];
  if (!reference || stableReferences.length !== before.stableReferences.length+1 ||
      reference.semanticRole !== 'sketch-support-face' || sketches.length > before.sketches.length+1) return false;
  if (sketch && ((id && sketch.id !== id) || sketch.support !== reference.id ||
      sketch.entities.length > 1 || sketch.entities.some(e=>e.type !== 'circle'))) return false;
  return JSON.stringify(before) === JSON.stringify({...now,
    sketches: sketches.slice(0, before.sketches.length),
    stableReferences: stableReferences.slice(0, before.stableReferences.length)});
}

let cancel: (()=>void) | null = null;
export function closeKompasHole() { cancel?.(); }

export function holeRestriction(id: string | null) {
  const stage = holeWizard.snapshot().stage;
  if (!id || stage === 'idle' || stage === 'complete' || id.startsWith('view.') || id === 'system.undo') return;
  return 'Завершите или отмените создание отверстия';
}

export function undoPendingHole(id: string | null) {
  if (!cancel) return false;
  const completed = holeWizard.snapshot().stage === 'complete';
  if (!completed && id !== 'system.undo') return false;
  if (!id?.startsWith('view.')) closeKompasHole();
  return !completed;
}

export function useHoleRollback(state: HoleState, open: boolean, cancelCommand: ()=>void) {
  const latest = useRef(cancelCommand);
  latest.current = cancelCommand;
  const owner = open ? state.documentId : null;
  useLayoutEffect(() => {
    if (!owner) return;
    const host = getFusionMeasureHost();
    const app = host?.app;
    const before = app?.createCheckpoint?.();
    const close = () => {
      if (cancel !== close) return;
      cancel = null;
      const hole = holeWizard.snapshot();
      holeWizard.dismiss(latest.current);
      if (hole.stage === 'complete') return;
      requestSketchWorkspaceExit();
      const current = getFusionMeasureHost();
      if (!before || !app?.restoreCheckpoint || current?.app !== app ||
        current.documentEpoch !== host?.documentEpoch || before.document.documentId !== owner ||
        !isDraft(before.document, app.getDocument(), hole.holeSketchId)) return;
      const failed = () => kompasShell.toast('Не удалось перестроить модель после отмены отверстия');
      void app.restoreCheckpoint(before).then(ok => { if (!ok) failed(); }, failed);
    };
    cancel = close;
    const key = (event: KeyboardEvent) => {
      if (kompasShell.get().pops.length) return;
      const editing = event.target instanceof HTMLElement && event.target.matches('input,textarea,[contenteditable]');
      const undo = !editing && (event.ctrlKey || event.metaKey) && event.code === 'KeyZ' && !event.shiftKey;
      if (event.key !== 'Escape' && (!undo || holeWizard.snapshot().stage === 'complete')) return;
      event.preventDefault();
      event.stopPropagation();
      close();
    };
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('keydown', key, true);
      close();
    };
  }, [owner]);
}
