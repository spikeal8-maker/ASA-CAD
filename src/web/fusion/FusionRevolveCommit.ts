import type { CadApplication } from '../../contracts/application';
import type { CadCommandMap } from '../../contracts/commands';
import { serializeCadDocument, type CadDocument } from '../../contracts/document';
import { analyzeSketchProfile } from '../../application/SketchProfile';
import {
  activeSession, matchesOpened, resetSession, sessionForDocument, updateSession,
} from './FusionRevolveSession';
import { revolveStateError } from './FusionRevolveState';

async function rollbackCommittedRevolve(
  app: CadApplication,
  beforeSnapshot: string,
  committedDocument: Readonly<CadDocument>,
  committedSnapshot: string,
): Promise<boolean> {
  const current = app.getDocument();
  if (current !== committedDocument || serializeCadDocument(current) !== committedSnapshot) return false;
  try {
    if (app.discardLastChange) await app.discardLastChange();
    else await app.undo();
  } catch {
    return false;
  }
  const restored = app.getDocument();
  return restored !== committedDocument && serializeCadDocument(restored) === beforeSnapshot;
}

function report(message: string): string {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('asa-live-error', { detail: message }));
  return message;
}

export async function commitFusionRevolve(document?: Readonly<CadDocument> | null): Promise<void> {
  const session = document === undefined ? activeSession() : sessionForDocument(document);
  if (!session || session.pending) return;
  const app = session.app;
  const cut = session.state.operation === 'cut';
  const finishError = (op: symbol, message: string, beforeDocument: Readonly<CadDocument>) => {
    if (session.pending === op) session.pending = null;
    report(message);
    const current = app.getDocument();
    const sameOpen = session.state.open && matchesOpened(session, current) && current.documentId === beforeDocument.documentId;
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
      (document !== undefined && document !== null && document !== current)) {
    resetSession(session);
    report(cut ? 'Документ изменился — вырезание вращением отменено' : 'Документ изменился — вращение отменено');
    return;
  }
  const sketch = current.sketches.find((item) => item.id === opened.sketchId);
  if (!sketch || !analyzeSketchProfile(sketch).ok) {
    resetSession(session);
    report(cut ? 'Документ изменился — вырезание вращением отменено' : 'Документ изменился — вращение отменено');
    return;
  }
  const invalid = revolveStateError(current, session.state);
  if (invalid) { updateSession(session, { error: invalid }); return; }
  const beforeDocument = current;
  const beforeSnapshot = serializeCadDocument(beforeDocument);
  const angle = session.state.angle;
  const rawAxis = session.state.axis;
  const axis = typeof rawAxis === 'object' ? { entityId: rawAxis.entityId } : rawAxis;
  const reverse = session.state.reverse;
  const op = Symbol('fusion-revolve-op');
  session.pending = op;
  updateSession(session, { busy: true, error: null });
  let committedDocument: Readonly<CadDocument> | null = null;
  let committedSnapshot = '';
  const rollback = async (committed: Readonly<CadDocument>, snapshot: string) => {
    session.rollingBack = true;
    try {
      const restored = await rollbackCommittedRevolve(app, beforeSnapshot, committed, snapshot);
      if (restored && session.opened && app.getDocument().kind === 'part' &&
          app.getDocument().documentId === session.opened.documentId) {
        const restoredDocument = app.getDocument();
        session.lastDocument = restoredDocument;
        session.opened = { app, document: restoredDocument, documentId: restoredDocument.documentId, sketchId: opened.sketchId };
      }
      return restored;
    } finally {
      session.rollingBack = false;
    }
  };
  try {
    const payload: CadCommandMap['feature.revolve'] = {
      sketchId: opened.sketchId, angle, axis, ...(reverse ? { reverse: true } : {}),
    };
    const created = cut
      ? await app.execute({ id: 'feature.cutRevolve', payload })
      : await app.execute({ id: 'feature.revolve', payload });
    if (!created.ok) {
      finishError(op, created.error?.message ?? (cut
        ? 'Не удалось выполнить вырезание вращением'
        : 'Не удалось создать элемент вращения'), beforeDocument);
      return;
    }
    committedDocument = app.getDocument();
    committedSnapshot = serializeCadDocument(committedDocument);
    if (committedDocument !== beforeDocument) {
      finishError(op, cut
        ? 'Документ изменился — вырезание вращением не выполнено'
        : 'Документ изменился — элемент вращения не создан', beforeDocument);
      return;
    }
    const rebuilt = await app.execute({ id: 'document.rebuild', payload: {} });
    if (!rebuilt.ok) {
      const restored = await rollback(committedDocument, committedSnapshot);
      const message = (rebuilt.error?.message ?? (cut
        ? 'Не удалось построить вырезание вращением'
        : 'Не удалось построить элемент вращения')) + (restored ? '' : ' · откат не подтверждён');
      finishError(op, message, beforeDocument);
      return;
    }
    if (session.pending === op) {
      session.pending = null;
      session.opened = null;
      updateSession(session, { open: false, busy: false, error: null });
    }
  } catch (error) {
    let message = error instanceof Error ? error.message : String(error);
    let restored = true;
    if (committedDocument) {
      restored = await rollback(committedDocument, committedSnapshot);
    } else {
      const now = app.getDocument();
      const snapshot = serializeCadDocument(now);
      if (now !== beforeDocument || snapshot !== beforeSnapshot) restored = await rollback(now, snapshot);
    }
    if (!restored) message += ' · откат не подтверждён';
    finishError(op, message, beforeDocument);
  }
}
