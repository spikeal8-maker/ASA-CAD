import type { CadApplication, CadApplicationState } from '../../contracts/application';
import type { CadDocument } from '../../contracts/document';

export interface FusionParametersHostSnapshot {
  app: CadApplication;
  state: Readonly<CadApplicationState>;
  registrationId: number;
  documentEpoch: number;
  revision: number;
  open: boolean;
}

interface ParametersSession {
  app: CadApplication;
  owners: Set<symbol>;
  subscription: (() => void) | null;
  open: boolean;
  openedDocumentId: string | null;
  lastDocument: Readonly<CadDocument>;
  documentEpoch: number;
  registrationId: number;
  revision: number;
  state: Readonly<CadApplicationState>;
  snapshot: FusionParametersHostSnapshot | null;
}

const sessions = new Map<CadApplication, ParametersSession>();
const registrations: Array<{ token: symbol; app: CadApplication }> = [];
const subscribers = new Set<() => void>();
let nextRegistrationId = 0;

function notify(): void {
  for (const listener of [...subscribers]) listener();
}

function isOpen(session: ParametersSession): boolean {
  const current = session.app.getDocument();
  return session.open && current.kind === 'part' && session.openedDocumentId === current.documentId;
}

function snapshotOf(session: ParametersSession): FusionParametersHostSnapshot {
  if (!session.snapshot) {
    session.snapshot = {
      app: session.app,
      state: session.state,
      registrationId: session.registrationId,
      documentEpoch: session.documentEpoch,
      revision: session.revision,
      open: isOpen(session),
    };
  }
  return session.snapshot;
}

function invalidate(session: ParametersSession): void {
  session.snapshot = null;
}

function sessionForDocument(document: Readonly<CadDocument> | null | undefined): ParametersSession | null {
  if (!document) return null;
  for (const session of sessions.values()) {
    if (session.app.getDocument() === document) return session;
  }
  for (const session of sessions.values()) {
    if (session.lastDocument === document) return session;
  }
  return null;
}

function activeSession(): ParametersSession | null {
  for (let index = registrations.length - 1; index >= 0; index--) {
    const entry = registrations[index];
    const session = sessions.get(entry.app);
    if (session && session.owners.has(entry.token)) return session;
  }
  return null;
}

/**
 * Registers one mounted application session. Owner-checked cleanup keeps an
 * unmounting session from clearing another session's registration or dialog.
 * Any real document replacement advances the epoch and closes the dialog.
 */
export function registerFusionParametersApplication(app: CadApplication): () => void {
  const token = Symbol('fusion-parameters-owner');
  let session = sessions.get(app);
  if (!session) {
    const created: ParametersSession = {
      app,
      owners: new Set(),
      subscription: null,
      open: false,
      openedDocumentId: null,
      lastDocument: app.getDocument(),
      documentEpoch: 0,
      registrationId: ++nextRegistrationId,
      revision: 0,
      state: app.getState(),
      snapshot: null,
    };
    session = created;
    sessions.set(app, created);
    try {
      created.subscription = app.subscribe((state) => {
        if (sessions.get(app) !== created) return;
        const next = app.getDocument();
        const previous = created.lastDocument;
        if (next !== previous) {
          const replaced = next.documentId !== previous.documentId
            || next.kind !== previous.kind
            || (!state.dirty && !state.canUndo && !state.canRedo);
          created.lastDocument = next;
          if (replaced) {
            created.documentEpoch += 1;
            created.open = false;
            created.openedDocumentId = null;
          }
        }
        created.state = state;
        created.revision += 1;
        invalidate(created);
        notify();
      });
    } catch {
      sessions.delete(app);
      throw new Error('Не удалось подписаться на приложение для параметров');
    }
  }
  session.owners.add(token);
  registrations.push({ token, app });
  invalidate(session);
  notify();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const current = sessions.get(app);
    if (current !== session) return;
    session.owners.delete(token);
    const index = registrations.findIndex((entry) => entry.token === token);
    if (index >= 0) registrations.splice(index, 1);
    if (session.owners.size === 0) {
      try { session.subscription?.(); } catch { /* disposed application */ }
      session.subscription = null;
      session.open = false;
      session.openedDocumentId = null;
      session.snapshot = null;
      sessions.delete(app);
    } else {
      invalidate(session);
    }
    notify();
  };
}

export function openFusionParameters(document?: Readonly<CadDocument> | null): boolean {
  const session = document === undefined ? activeSession() : sessionForDocument(document);
  if (!session) return false;
  const current = session.app.getDocument();
  if (current.kind !== 'part') return false;
  if (document !== undefined && document !== null && document !== current) return false;
  if (isOpen(session)) return true;
  session.open = true;
  session.openedDocumentId = current.documentId;
  invalidate(session);
  notify();
  return true;
}

export function closeFusionParameters(document?: Readonly<CadDocument> | null): boolean {
  const session = document === undefined ? activeSession() : sessionForDocument(document);
  if (!session || !session.open) return false;
  session.open = false;
  session.openedDocumentId = null;
  invalidate(session);
  notify();
  return true;
}

export function resetFusionParametersForDocument(document: Readonly<CadDocument> | null): void {
  const session = sessionForDocument(document);
  if (!session) return;
  if (!session.open && session.openedDocumentId === null) return;
  session.open = false;
  session.openedDocumentId = null;
  invalidate(session);
  notify();
}

export function subscribeFusionParameters(listener: () => void): () => void {
  subscribers.add(listener);
  return () => { subscribers.delete(listener); };
}

export function getFusionParametersHostFor(
  document: Readonly<CadDocument> | null,
): FusionParametersHostSnapshot | null {
  const session = sessionForDocument(document);
  return session ? snapshotOf(session) : null;
}
