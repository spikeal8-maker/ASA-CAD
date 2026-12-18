import type { CadApplication, CadApplicationCheckpoint } from '../../contracts/application';
import type { CadCommandMap } from '../../contracts/commands';
import { serializeCadDocument, type CadDocument } from '../../contracts/document';
import type { CadStableReferenceId } from '../../contracts/ids';
import {
  activeSession, matchesOpened, resetSession, sessionForDocument, shellThicknessError, updateSession,
} from './FusionShellSession';

function report(message: string): string {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('asa-live-error', { detail: message }));
  return message;
}

async function restoreBefore(app: CadApplication, beforeSnapshot: string): Promise<boolean> {
  for (let attempt = 0; attempt < 64; attempt++) {
    const current = app.getDocument();
    if (serializeCadDocument(current) === beforeSnapshot) return true;
    try {
      if (app.discardLastChange) {
        const beforeDiscard = serializeCadDocument(current);
        const discarded = await app.discardLastChange();
        if (discarded.ok && discarded.changed && serializeCadDocument(app.getDocument()) !== beforeDiscard) continue;
      }
      const undone = await app.undo();
      if (!undone.ok || !undone.changed) return false;
    } catch {
      return false;
    }
  }
  return serializeCadDocument(app.getDocument()) === beforeSnapshot;
}

function volumeFailure(beforeVolume: number | null, afterVolume: number | null): string | null {
  if (afterVolume === null) return beforeVolume === null ? null : 'Оболочка не построена — не удалось проверить объём результата';
  if (!Number.isFinite(afterVolume) || afterVolume <= 0) return 'Оболочка не построена — нулевой объём результата';
  if (beforeVolume !== null) {
    const tolerance = Math.max(1e-6, Math.abs(beforeVolume) * 1e-7);
    if (beforeVolume - afterVolume <= tolerance) return 'Оболочка не построена — объём тела не уменьшился';
  }
  return null;
}

export async function commitFusionShell(document?: Readonly<CadDocument> | null): Promise<void> {
  const session = document === undefined ? activeSession() : sessionForDocument(document);
  if (!session || session.pending) return;
  const app = session.app;
  const finishError = (op: symbol, message: string, beforeDocument: Readonly<CadDocument>) => {
    if (session.pending === op) session.pending = null;
    report(message);
    const current = app.getDocument();
    const sameOpen = session.state.open && matchesOpened(session, current) &&
      current.documentId === beforeDocument.documentId;
    if (sameOpen) updateSession(session, { busy: false, error: message });
    else {
      session.opened = null;
      updateSession(session, { open: false, busy: false, error: null });
    }
  };
  const current = app.getDocument();
  const opened = session.opened;
  if (!session.state.open || !opened || opened.app !== app || opened.document !== current ||
      current.kind !== 'part' || opened.documentId !== current.documentId ||
      (document !== undefined && document !== null && document !== current) ||
      current.bodies.length === 0) {
    resetSession(session);
    report('Документ изменился — создание оболочки отменено');
    return;
  }
  const invalid = shellThicknessError(session.state.thickness);
  if (invalid) { updateSession(session, { error: invalid }); return; }
  const beforeDocument = current;
  const beforeSnapshot = serializeCadDocument(beforeDocument);
  const beforeVolume = app.getModelVolume?.() ?? null;
  const checkpoint: CadApplicationCheckpoint | null = app.createCheckpoint?.() ?? null;
  const thickness = session.state.thickness;
  const picks = session.state.picks.map((pick) => ({
    sourceFeatureId: pick.sourceFeatureId,
    point: [pick.point[0], pick.point[1], pick.point[2]] as [number, number, number],
  }));
  const op = Symbol('fusion-shell-op');
  session.pending = op;
  updateSession(session, { busy: true, error: null });
  let mutated = false;
  const rollback = async (): Promise<boolean> => {
    session.rollingBack = true;
    try {
      let restored = false;
      if (checkpoint && app.restoreCheckpoint) {
        try {
          restored = await app.restoreCheckpoint(checkpoint);
        } catch {
          restored = false;
        }
        if (serializeCadDocument(app.getDocument()) !== beforeSnapshot) {
          restored = await restoreBefore(app, beforeSnapshot);
        }
      } else {
        restored = await restoreBefore(app, beforeSnapshot);
      }
      if (serializeCadDocument(app.getDocument()) === beforeSnapshot && session.opened &&
          app.getDocument().kind === 'part' && app.getDocument().documentId === session.opened.documentId) {
        const restoredDocument = app.getDocument();
        session.lastDocument = restoredDocument;
        session.opened = { app, document: restoredDocument, documentId: restoredDocument.documentId };
      }
      return restored && serializeCadDocument(app.getDocument()) === beforeSnapshot;
    } finally {
      session.rollingBack = false;
    }
  };
  try {
    const references: CadStableReferenceId[] = [];
    for (const pick of picks) {
      mutated = true;
      const reference = await app.captureReference({
        kind: 'face',
        sourceFeatureId: pick.sourceFeatureId,
        point: [pick.point[0], pick.point[1], pick.point[2]],
        semanticRole: 'shell-remove-face',
      });
      references.push(reference);
    }
    const payload: CadCommandMap['feature.shell'] = {
      thickness, ...(references.length > 0 ? { references } : {}),
    };
    mutated = true;
    const created = await app.execute({ id: 'feature.shell', payload });
    if (!created.ok) {
      const restored = await rollback();
      finishError(op, (created.error?.message ?? 'Не удалось создать оболочку') +
        (restored ? '' : ' · откат не подтверждён'), beforeDocument);
      return;
    }
    const rebuilt = await app.execute({ id: 'document.rebuild', payload: {} });
    if (!rebuilt.ok) {
      const restored = await rollback();
      finishError(op, (rebuilt.error?.message ?? 'Не удалось построить оболочку') +
        (restored ? '' : ' · откат не подтверждён'), beforeDocument);
      return;
    }
    const invalidVolume = volumeFailure(beforeVolume, app.getModelVolume?.() ?? null);
    if (invalidVolume) {
      const restored = await rollback();
      finishError(op, invalidVolume + (restored ? '' : ' · откат не подтверждён'), beforeDocument);
      return;
    }
    if (session.pending === op) {
      session.pending = null;
      session.opened = null;
      updateSession(session, { open: false, busy: false, error: null, picks: [] });
    }
  } catch (error) {
    let message = error instanceof Error ? error.message : String(error);
    if (mutated) {
      try {
        if (!(await rollback())) message += ' · откат не подтверждён';
      } catch {
        message += ' · откат не подтверждён';
      }
    }
    finishError(op, message, beforeDocument);
  }
}
