import {primitiveCommand,primitiveError} from './FusionRound';
import type { CadApplication } from '../../contracts/application';
import type { CadCommandMap } from '../../contracts/commands';
import { serializeCadDocument, type CadDocument } from '../../contracts/document';
import { boxAdditiveAvailability } from '../../application/commands/BoxFeature';
import {
  activeSession, boxSizeError, matchesOpened, resetSession, sessionForDocument, updateSession,
} from './FusionBoxSession';

async function rollbackCommittedBox(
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

export async function commitFusionBox(document?: Readonly<CadDocument> | null): Promise<void> {
  const session = document === undefined ? activeSession() : sessionForDocument(document);
  if (!session || session.pending) return;
  const app = session.app;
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
      (document !== undefined && document !== null && document !== current) ||
      !boxAdditiveAvailability(current).enabled) {
    resetSession(session);
    report(session.state.draft?'Документ изменился — операция отменена':'Документ изменился — создание бруска отменено');
    return;
  }
  const draft=session.state.draft;
  const invalid = draft?primitiveError(draft):boxSizeError(session.state.sizeX, session.state.sizeY, session.state.sizeZ);
  if (invalid) { updateSession(session, { error: invalid }); return; }
  const beforeDocument = current;
  const beforeSnapshot = serializeCadDocument(beforeDocument);
  const sizeX = session.state.sizeX, sizeY = session.state.sizeY, sizeZ = session.state.sizeZ;
  const op = Symbol('fusion-box-op');
  session.pending = op;
  updateSession(session, { busy: true, error: null });
  let committedDocument: Readonly<CadDocument> | null = null;
  let committedSnapshot = '';
  const rollback = async (committed: Readonly<CadDocument>, snapshot: string) => {
    session.rollingBack = true;
    try {
      const restored = await rollbackCommittedBox(app, beforeSnapshot, committed, snapshot);
      if (restored && session.opened && app.getDocument().kind === 'part' &&
          app.getDocument().documentId === session.opened.documentId) {
        const restoredDocument = app.getDocument();
        session.lastDocument = restoredDocument;
        session.opened = { app, document: restoredDocument, documentId: restoredDocument.documentId };
      }
      return restored;
    } finally {
      session.rollingBack = false;
    }
  };
  try {
    const additive = beforeDocument.sketches.length > 0 || beforeDocument.bodies.length > 0 || beforeDocument.features.length > 0 ||
      beforeDocument.constraints.length > 0 || beforeDocument.dimensions.length > 0 || beforeDocument.stableReferences.length > 0;
    const payload: CadCommandMap['feature.box'] = { sizeX, sizeY, sizeZ, ...(additive ? { additive: true } : {}) };
    const priorVolume=draft&&!draft.free?app.getModelVolume?.():null;
    const created = await app.execute(draft?primitiveCommand(current,draft):{ id: 'feature.box', payload });
    if (!created.ok) {
      finishError(op, created.error?.message ?? (draft?'Не удалось создать тело':'Не удалось создать брусок'), beforeDocument);
      return;
    }
    committedDocument = app.getDocument();
    committedSnapshot = serializeCadDocument(committedDocument);
    if (committedDocument !== beforeDocument) {
      finishError(op, draft?'Документ изменился — тело не создано':'Документ изменился — брусок не создан', beforeDocument);
      return;
    }
    const rebuilt = await app.execute({ id: 'document.rebuild', payload: {} });
    const volume=priorVolume==null?null:app.getModelVolume?.();
    const unchanged=priorVolume!=null&&volume!=null&&Math.abs(priorVolume-volume)<1e-8;
    if (!rebuilt.ok||unchanged) {
      const restored = await rollback(committedDocument, committedSnapshot);
      const message = (unchanged?'Фигура не меняет объём детали':rebuilt.error?.message ?? (draft?'Не удалось построить тело':'Не удалось построить тело бруска')) + (restored ? '' : ' · откат не подтверждён');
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

