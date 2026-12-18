import type { CadApplication } from '../../contracts/application';
import type { CadCommandMap, CadCommandResult } from '../../contracts/commands';
import { serializeCadDocument, type CadDocument } from '../../contracts/document';
import {
  activeSession,
  matchesOpened,
  resetSession,
  sessionForDocument,
  updateSession,
} from './FusionSketchFillet';

function report(message: string): string {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('asa-live-error', { detail: message }));
  return message;
}

async function rollbackCommittedFillet(
  app: CadApplication,
  beforeSnapshot: string,
  committed: Readonly<CadDocument>,
  committedSnapshot: string,
): Promise<boolean> {
  const current = app.getDocument();
  if (current !== committed || serializeCadDocument(current) !== committedSnapshot) return false;
  try {
    if (app.discardLastChange) await app.discardLastChange();
    else await app.undo();
  } catch {
    return false;
  }
  return serializeCadDocument(app.getDocument()) === beforeSnapshot;
}

export async function commitFusionSketchFillet(document?: Readonly<CadDocument> | null): Promise<CadCommandResult | null> {
  const session = document === undefined ? activeSession() : sessionForDocument(document);
  if (!session || session.pending) return null;
  const app = session.app;
  const finishError = (op: symbol, message: string, beforeDocument: Readonly<CadDocument>) => {
    if (session.pending === op) session.pending = null;
    const current = app.getDocument();
    report(message);
    const sameOpen = session.state.open && matchesOpened(session, current)
      && current.documentId === beforeDocument.documentId;
    if (sameOpen) updateSession(session, { busy: false, error: message });
    else resetSession(session);
  };
  const current = app.getDocument();
  const opened = session.opened;
  if (!session.state.open || !opened || opened.app !== app || opened.document !== current
      || current.kind !== 'part' || opened.documentId !== current.documentId
      || (document !== undefined && document !== null && document !== current)
      || !session.state.preview || !session.state.firstEntityId || !session.state.secondEntityId) {
    const message = session.state.error ?? 'Документ изменился — скругление отменено';
    resetSession(session);
    report(message);
    return null;
  }
  const op = Symbol('fusion-sketch-fillet-op');
  session.pending = op;
  updateSession(session, { busy: true, error: null });
  const beforeSnapshot = serializeCadDocument(current);
  let committed: Readonly<CadDocument> | null = null;
  let committedSnapshot = '';
  try {
    const payload: CadCommandMap['sketch.fillet'] = {
      sketchId: opened.sketchId,
      entityIds: [session.state.firstEntityId, session.state.secondEntityId],
      radius: session.state.radius,
    };
    const result = await app.execute({ id: 'sketch.fillet', payload });
    if (!result.ok || !result.changed) {
      finishError(op, result.error?.message ?? 'Не удалось выполнить скругление', current);
      return null;
    }
    committed = app.getDocument();
    committedSnapshot = serializeCadDocument(committed);
    if (committedSnapshot === beforeSnapshot) {
      finishError(op, 'Документ не изменился — скругление не создано', current);
      return null;
    }
    const warnings = result.warnings ?? [];
    const notice = warnings.length ? `Скругление выполнено · ${warnings.join(' · ')}` : null;
    if (session.pending === op) {
      session.pending = null;
      resetSession(session, notice);
    }
    if (notice) report(notice);
    return result;
  } catch (error) {
    let message = error instanceof Error ? error.message : String(error);
    if (committed) {
      try {
        const now = app.getDocument();
        const snapshot = serializeCadDocument(now);
        if (snapshot !== beforeSnapshot
            && !(await rollbackCommittedFillet(app, beforeSnapshot, now, snapshot))) {
          message += ' · откат не подтверждён';
        }
      } catch {
        message += ' · откат не подтверждён';
      }
    }
    finishError(op, message, current);
    return null;
  }
}
