import type { CadApplication } from '../../contracts/application';
import type { CadDocument } from '../../contracts/document';
import type { CadFeatureId } from '../../contracts/ids';

export type FusionShellWorkspace = 'solid' | 'sketch';

export interface FusionShellPick {
  sourceFeatureId: CadFeatureId;
  point: readonly [number, number, number];
  meshId?: string;
  faceIndex?: number;
}

export interface FusionShellState {
  open: boolean;
  thickness: number;
  picks: FusionShellPick[];
  error: string | null;
  busy: boolean;
}

export const FUSION_SHELL_DEFAULT_THICKNESS = 2;
const CLOSED: FusionShellState = {
  open: false, thickness: FUSION_SHELL_DEFAULT_THICKNESS, picks: [], error: null, busy: false,
};

interface OpenedShell {
  app: CadApplication;
  document: Readonly<CadDocument>;
  documentId: string;
}

export interface ShellSession {
  app: CadApplication;
  state: FusionShellState;
  opened: OpenedShell | null;
  lastDocument: Readonly<CadDocument> | null;
  pending: symbol | null;
  rollingBack: boolean;
  owners: Set<symbol>;
}

const sessions = new Map<CadApplication, ShellSession>();
const registrations: Array<{ token: symbol; app: CadApplication }> = [];
const subscribers = new Set<() => void>();

function notify(): void {
  for (const listener of [...subscribers]) listener();
}

export function shellThicknessError(thickness: number): string | null {
  return Number.isFinite(thickness) && thickness > 0
    ? null
    : 'Толщина оболочки должна быть больше 0';
}

export function updateSession(session: ShellSession, patch: Partial<FusionShellState>): void {
  const next = { ...session.state, ...patch };
  if (JSON.stringify(next) === JSON.stringify(session.state)) return;
  session.state = next;
  notify();
}

export function resetSession(session: ShellSession): void {
  session.opened = null;
  updateSession(session, { ...CLOSED });
}

function getSession(app: CadApplication): ShellSession {
  let session = sessions.get(app);
  if (!session) {
    session = {
      app, state: CLOSED, opened: null, lastDocument: null, pending: null, rollingBack: false, owners: new Set(),
    };
    sessions.set(app, session);
  }
  return session;
}

export function activeSession(): ShellSession | null {
  for (let index = registrations.length - 1; index >= 0; index--) {
    const session = sessions.get(registrations[index].app);
    if (session && session.owners.size > 0) return session;
  }
  return null;
}

export function sessionForDocument(document: Readonly<CadDocument> | null | undefined): ShellSession | null {
  if (!document) return null;
  for (const session of sessions.values()) {
    if (session.app.getDocument() === document) {
      session.lastDocument = document;
      return session;
    }
  }
  for (const session of sessions.values()) if (session.lastDocument === document) return session;
  return null;
}

function openSessionFor(document: Readonly<CadDocument> | null | undefined): ShellSession | null {
  if (document === undefined) return activeSession();
  if (document === null) return null;
  for (const session of sessions.values()) {
    if (session.app.getDocument() === document) {
      session.lastDocument = document;
      return session;
    }
  }
  return null;
}

export function matchesOpened(session: ShellSession, document: Readonly<CadDocument> | null): boolean {
  return !!document && document.kind === 'part' && session.opened !== null &&
    session.opened.app === session.app && session.opened.document === document &&
    session.opened.documentId === document.documentId && session.app.getDocument() === document;
}

/** Registers one mounted application session with owner-checked cleanup. */
export function registerFusionShellApplication(app: CadApplication): () => void {
  const token = Symbol('fusion-shell-owner');
  const session = getSession(app);
  session.owners.add(token);
  registrations.push({ token, app });
  session.lastDocument = app.getDocument();
  resetSession(session);
  let lastDocument = app.getDocument();
  const unsubscribe = app.subscribe(() => {
    const document = app.getDocument();
    if (document === lastDocument && document.kind === 'part') return;
    lastDocument = document;
    session.lastDocument = document;
    if (!session.rollingBack) resetSession(session);
  });
  notify();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    try { unsubscribe(); } catch { /* disposed application */ }
    session.owners.delete(token);
    const index = registrations.findIndex(entry => entry.token === token);
    if (index >= 0) registrations.splice(index, 1);
    if (session.owners.size === 0) {
      resetSession(session);
      if (sessions.get(app) === session) sessions.delete(app);
    }
    notify();
  };
}

export function getFusionShellStateFor(document: Readonly<CadDocument> | null): FusionShellState {
  const session = sessionForDocument(document);
  if (!session) return CLOSED;
  if ((session.pending || session.rollingBack) && session.state.open) return session.state;
  if (session.state.open && !matchesOpened(session, document)) return CLOSED;
  return session.state;
}

export function subscribeFusionShell(listener: () => void): () => void {
  subscribers.add(listener);
  return () => { subscribers.delete(listener); };
}

export function openFusionShell(document?: Readonly<CadDocument> | null): void {
  const session = openSessionFor(document);
  if (!session || session.pending || session.state.open) return;
  const current = session.app.getDocument();
  if (current.kind !== 'part' || current.bodies.length === 0) return;
  if (document && current !== document) return;
  session.lastDocument = current;
  session.opened = { app: session.app, document: current, documentId: current.documentId };
  updateSession(session, {
    open: true, thickness: FUSION_SHELL_DEFAULT_THICKNESS, picks: [], error: null, busy: false,
  });
}

export function closeFusionShell(document?: Readonly<CadDocument> | null): void {
  const session = document === undefined ? activeSession() : sessionForDocument(document);
  if (!session || !session.state.open || session.state.busy) return;
  session.opened = null;
  updateSession(session, { open: false, error: null, picks: [] });
}

export function resetFusionShellForApplication(app: CadApplication | null): void {
  if (!app) return;
  const session = sessions.get(app);
  if (!session) return;
  session.lastDocument = app.getDocument();
  resetSession(session);
}

export function resetFusionShellForDocument(document: Readonly<CadDocument> | null): void {
  if (!document) return;
  const session = sessionForDocument(document);
  if (session) resetSession(session);
}

export function syncFusionShellContext(
  document: Readonly<CadDocument> | null,
  context: { activeCommand?: string | null; workspace?: FusionShellWorkspace },
): void {
  if (!document) return;
  const session = sessionForDocument(document);
  if (!session || (!session.state.open && !session.opened)) return;
  if (session.pending || session.rollingBack) return;
  const valid = document.kind === 'part' && matchesOpened(session, document) &&
    (context.workspace ?? 'solid') === 'solid' && !context.activeCommand &&
    document.bodies.length > 0;
  if (!valid) resetSession(session);
}

export function setFusionShellThickness(document: Readonly<CadDocument> | null, thickness: number): void {
  const session = sessionForDocument(document);
  if (!session || session.state.busy || !session.state.open) return;
  updateSession(session, { thickness, error: null });
}

export function addFusionShellPick(document: Readonly<CadDocument> | null, pick: FusionShellPick): void {
  const session = sessionForDocument(document);
  if (!session || session.state.busy || !session.state.open) return;
  const [x, y, z] = pick.point;
  if (![x, y, z].every(Number.isFinite)) return;
  const identity = typeof pick.meshId === 'string' && typeof pick.faceIndex === 'number' &&
    Number.isFinite(pick.faceIndex) ? { meshId: pick.meshId, faceIndex: pick.faceIndex } : null;
  const duplicate = session.state.picks.some((item) => {
    if (item.sourceFeatureId !== pick.sourceFeatureId) return false;
    if (identity && typeof item.meshId === 'string' && typeof item.faceIndex === 'number') {
      return item.meshId === identity.meshId && item.faceIndex === identity.faceIndex;
    }
    return Math.hypot(item.point[0] - x, item.point[1] - y, item.point[2] - z) < 1e-3;
  });
  if (duplicate) return;
  updateSession(session, {
    picks: [...session.state.picks, {
      sourceFeatureId: pick.sourceFeatureId, point: [x, y, z], ...(identity ?? {}),
    }],
    error: null,
  });
}

export function clearFusionShellPicks(document: Readonly<CadDocument> | null): void {
  const session = sessionForDocument(document);
  if (!session || session.state.busy || !session.state.open) return;
  updateSession(session, { picks: [], error: null });
}
