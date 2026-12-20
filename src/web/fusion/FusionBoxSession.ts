import {objectsOf} from '../../contracts/objects';
import {independentBox,type PrimitiveDraft,type PrimitiveField} from './FusionRound';
import type { CadApplication } from '../../contracts/application';
import type { CadDocument } from '../../contracts/document';
import { boxAdditiveAvailability } from '../../application/commands/BoxFeature';

export type FusionBoxField = 'sizeX' | 'sizeY' | 'sizeZ';
export type FusionBoxWorkspace = 'solid' | 'sketch';

export interface FusionBoxState {
  draft?:PrimitiveDraft;
  open: boolean;
  sizeX: number;
  sizeY: number;
  sizeZ: number;
  error: string | null;
  busy: boolean;
}

export const BOX_SIZE_MIN = 0.01;
export const BOX_SIZE_MAX = 100000;
const CLOSED: FusionBoxState = { open: false, sizeX: 60, sizeY: 40, sizeZ: 10, error: null, busy: false };

interface OpenedBox {
  app: CadApplication;
  document: Readonly<CadDocument>;
  documentId: string;
}

export interface BoxSession {
  app: CadApplication;
  state: FusionBoxState;
  opened: OpenedBox | null;
  lastDocument: Readonly<CadDocument> | null;
  pending: symbol | null;
  rollingBack: boolean;
  owners: Set<symbol>;
}

const sessions = new Map<CadApplication, BoxSession>();
const registrations: Array<{ token: symbol; app: CadApplication }> = [];
const subscribers = new Set<() => void>();

function notify(): void {
  for (const listener of [...subscribers]) listener();
}

export function updateSession(session: BoxSession, patch: Partial<FusionBoxState>): void {
  const next = { ...session.state, ...patch };
  if (JSON.stringify(next) === JSON.stringify(session.state)) return;
  session.state = next;
  notify();
}

export function resetSession(session: BoxSession): void {
  session.opened = null;
  updateSession(session, { open: false, busy: false, error: null });
}

function getSession(app: CadApplication): BoxSession {
  let session = sessions.get(app);
  if (!session) {
    session = { app, state: CLOSED, opened: null, lastDocument: null, pending: null, rollingBack: false, owners: new Set() };
    sessions.set(app, session);
  }
  return session;
}

export function activeSession(): BoxSession | null {
  for (let index = registrations.length - 1; index >= 0; index--) {
    const session = sessions.get(registrations[index].app);
    if (session && session.owners.size > 0) return session;
  }
  return null;
}

export function sessionForDocument(document: Readonly<CadDocument> | null | undefined): BoxSession | null {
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

function openSessionFor(document: Readonly<CadDocument> | null | undefined): BoxSession | null {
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

export function matchesOpened(session: BoxSession, document: Readonly<CadDocument> | null): boolean {
  return !!document && document.kind === 'part' && session.opened !== null &&
    session.opened.app === session.app && session.opened.document === document &&
    session.opened.documentId === document.documentId && session.app.getDocument() === document;
}

export function boxSizeError(sizeX: number, sizeY: number, sizeZ: number): string | null {
  return [sizeX, sizeY, sizeZ].every(n => Number.isFinite(n) && n >= BOX_SIZE_MIN && n <= BOX_SIZE_MAX)
    ? null
    : 'Размеры бруска должны быть от 0,01 до 100 000 мм';
}

/**
 * Registers one mounted application session. Cleanup is owner-checked so an
 * unmounting session never clears another session's registration or state;
 * replacing the document inside the same app resets only that session.
 */
export function registerFusionBoxApplication(app: CadApplication): () => void {
  const token = Symbol('fusion-box-owner');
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

export function getFusionBoxStateFor(document: Readonly<CadDocument> | null): FusionBoxState {
  const session = sessionForDocument(document);
  if (!session) return CLOSED;
  if (session.state.open && !matchesOpened(session, document)) return CLOSED;
  return session.state;
}

export function subscribeFusionBox(listener: () => void): () => void {
  subscribers.add(listener);
  return () => { subscribers.delete(listener); };
}

export function openFusionBox(document?: Readonly<CadDocument> | null, draft?:PrimitiveDraft): void {
  const session = openSessionFor(document);
  if (!session || session.pending) return;
  const current = session.app.getDocument();
  if (current.kind !== 'part' || !boxAdditiveAvailability(current).enabled) return;
  if (document && current !== document) return;
  session.lastDocument = current;
  session.opened = { app: session.app, document: current, documentId: current.documentId };
  if(!draft&&objectsOf(current)&&session.app.getCommandAvailability('feature.objects').enabled)draft=independentBox();
  updateSession(session, { open: true, draft, sizeX: 60, sizeY: 40, sizeZ: 10, error: null, busy: false });
}

export function closeFusionBox(document?: Readonly<CadDocument> | null): void {
  const session = document === undefined ? activeSession() : sessionForDocument(document);
  if (!session || !session.state.open || session.state.busy) return;
  session.opened = null;
  updateSession(session, { open: false, error: null });
}

export function resetFusionBoxForApplication(app: CadApplication | null): void {
  if (!app) return;
  const session = sessions.get(app);
  if (!session) return;
  session.lastDocument = app.getDocument();
  resetSession(session);
}

export function resetFusionBoxForDocument(document: Readonly<CadDocument> | null): void {
  if (!document) return;
  const session = sessionForDocument(document);
  if (session) resetSession(session);
}

export function syncFusionBoxContext(
  document: Readonly<CadDocument> | null,
  context: { activeCommand?: string | null; workspace?: FusionBoxWorkspace },
): void {
  if (!document) return;
  const session = sessionForDocument(document);
  if (!session || (!session.state.open && !session.opened)) return;
  const valid = document.kind === 'part' && matchesOpened(session, document) &&
    (context.workspace ?? 'solid') === 'solid' && !context.activeCommand &&
    boxAdditiveAvailability(document).enabled;
  if (!valid) resetSession(session);
}

export function setFusionBoxField(document: Readonly<CadDocument> | null, field: FusionBoxField, value: number): void {
  const session = sessionForDocument(document);
  if (!session || session.state.busy || !session.state.open) return;
  updateSession(session, { [field]: value, error: null } as Partial<FusionBoxState>);
}

export function setPrimitiveField(document:Readonly<CadDocument>|null,field:PrimitiveField,value:number){
  const session=sessionForDocument(document);
  if(!session?.state.open||session.state.busy||!session.state.draft)return;
  updateSession(session,{draft:{...session.state.draft,[field]:value},error:null});
}
