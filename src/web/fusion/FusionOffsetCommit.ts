import type { CadApplication } from '../../contracts/application';
import type { CadCommandMap } from '../../contracts/commands';
import { serializeCadDocument, type CadDocument } from '../../contracts/document';
import {
  activeSession,
  matchesOpened,
  resetSession,
  sessionForDocument,
  updateSession,
} from './FusionOffset';

function report(message: string): string {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('asa-live-error', { detail: message }));
  return message;
}

async function rollbackCommittedOffset(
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

export async function commitFusionOffset(document?: Readonly<CadDocument> | null): Promise<void> {
  const session = document === undefined ? activeSession() : sessionForDocument(document);
  if (!session || session.pending) return;
  const app = session.app;
  const finishError = (op: symbol, message: string, beforeDocument: Readonly<CadDocument>) => {
    if (session.pending === op) session.pending = null;
    const current = app.getDocument();
    report(message);
    const sameOpen = session.state.open && matchesOpened(session, current) &&
      current.documentId === beforeDocument.documentId;
    if (sameOpen) updateSession(session, { busy: false, error: message });
    else resetSession(session);
  };
  const current = app.getDocument();
  const opened = session.opened;
  if (!session.state.open || !opened || opened.app !== app || opened.document !== current ||
      current.kind !== 'part' || opened.documentId !== current.documentId ||
      (document !== undefined && document !== null && document !== current) ||
      !session.state.preview) {
    resetSession(session);
    report('Документ изменился — смещение отменено');
    return;
  }
  const op = Symbol('fusion-offset-op');
  session.pending = op;
  updateSession(session, { busy: true, error: null });
  const beforeSnapshot = serializeCadDocument(current);
  let committed: Readonly<CadDocument> | null = null;
  let committedSnapshot = '';
  try {
    const side = session.state.side;
    const payload: CadCommandMap['sketch.offset'] = {
      sketchId: opened.sketchId,
      entityId: opened.entityId,
      distance: session.state.distance,
      ...(side ? { side } : {}),
    };
    const result = await app.execute({ id: 'sketch.offset', payload });
    if (!result.ok || !result.changed) {
      finishError(op, result.error?.message ?? 'Не удалось выполнить смещение', current);
      return;
    }
    committed = app.getDocument();
    committedSnapshot = serializeCadDocument(committed);
    if (committedSnapshot === beforeSnapshot) {
      finishError(op, 'Документ не изменился — смещение не создано', current);
      return;
    }
    if (session.pending === op) {
      session.pending = null;
      resetSession(session);
    }
  } catch (error) {
    let message = error instanceof Error ? error.message : String(error);
    if (committed) {
      try {
        const now = app.getDocument();
        const snapshot = serializeCadDocument(now);
        if (snapshot !== beforeSnapshot &&
            !(await rollbackCommittedOffset(app, beforeSnapshot, now, snapshot))) {
          message += ' · откат не подтверждён';
        }
      } catch {
        message += ' · откат не подтверждён';
      }
    }
    finishError(op, message, current);
  }
}
