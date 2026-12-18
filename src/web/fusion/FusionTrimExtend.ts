import type { CadApplication } from '../../contracts/application';
import type { CadCommand, CadCommandResult } from '../../contracts/commands';
import type { CadDocument, CadSketchEntity } from '../../contracts/document';
import type { CadSketchEntityId, CadSketchId } from '../../contracts/ids';

export type FusionTrimExtendTool = 'trim' | 'extend';
export type FusionTrimExtendWorkspace = 'solid' | 'sketch';

export interface FusionTrimExtendState {
  tool: FusionTrimExtendTool | null;
  sketchId: CadSketchId | null;
  busy: boolean;
  error: string | null;
  notice: string | null;
}

export interface FusionTrimExtendContext {
  workspace: string;
  activeSketchId: CadSketchId | null;
  activeCommand: string | null;
}

export interface TrimExtendSession {
  app: CadApplication;
  state: FusionTrimExtendState;
  lastDocumentId: string | null;
  lastKind: string | null;
  pending: symbol | null;
  owners: Set<symbol>;
}

const IDLE: FusionTrimExtendState = { tool: null, sketchId: null, busy: false, error: null, notice: null };
const sessions = new Map<CadApplication, TrimExtendSession>();
const registrations: Array<{ token: symbol; app: CadApplication }> = [];
const subscribers = new Set<() => void>();

function notify(): void {
  for (const listener of [...subscribers]) listener();
}

export function isTrimExtendEligibleEntity(tool: FusionTrimExtendTool, entity: Pick<CadSketchEntity, 'type'>): boolean {
  return tool === 'trim'
    ? entity.type === 'line' || entity.type === 'circle' || entity.type === 'arc'
    : entity.type === 'line' || entity.type === 'arc';
}

export function hasTrimExtendEligibleEntity(
  sketch: Readonly<{ entities: readonly CadSketchEntity[] }> | null | undefined,
  tool: FusionTrimExtendTool,
): boolean {
  return Boolean(sketch?.entities.some(entity => isTrimExtendEligibleEntity(tool, entity)));
}

function updateSession(session: TrimExtendSession, patch: Partial<FusionTrimExtendState>): void {
  const next = { ...session.state, ...patch };
  if (JSON.stringify(next) === JSON.stringify(session.state)) return;
  session.state = next;
  notify();
}

function resetSession(session: TrimExtendSession): void {
  updateSession(session, IDLE);
}

function getSession(app: CadApplication): TrimExtendSession {
  let session = sessions.get(app);
  if (!session) {
    session = { app, state: IDLE, lastDocumentId: null, lastKind: null, pending: null, owners: new Set() };
    sessions.set(app, session);
  }
  return session;
}

export function activeSession(): TrimExtendSession | null {
  for (let index = registrations.length - 1; index >= 0; index--) {
    const session = sessions.get(registrations[index].app);
    if (session && session.owners.size > 0) return session;
  }
  return null;
}

export function sessionForDocument(document: Readonly<CadDocument> | null | undefined): TrimExtendSession | null {
  if (!document) return null;
  for (const session of sessions.values()) {
    if (session.app.getDocument() === document) return session;
    if (session.lastDocumentId === document.documentId && session.lastKind === document.kind) return session;
  }
  return null;
}

/** Registers one mounted application session; document replacement resets the transient tool. */
export function registerFusionTrimExtendApplication(app: CadApplication): () => void {
  const token = Symbol('fusion-trim-extend-owner');
  const session = getSession(app);
  session.owners.add(token);
  registrations.push({ token, app });
  const initial = app.getDocument();
  session.lastDocumentId = initial.documentId;
  session.lastKind = initial.kind;
  resetSession(session);
  const unsubscribe = app.subscribe(() => {
    const document = app.getDocument();
    const replaced = document.documentId !== session.lastDocumentId || document.kind !== session.lastKind;
    session.lastDocumentId = document.documentId;
    session.lastKind = document.kind;
    if (replaced && !session.pending) resetSession(session);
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

export function getFusionTrimExtendStateFor(document: Readonly<CadDocument> | null | undefined): FusionTrimExtendState {
  return sessionForDocument(document)?.state ?? IDLE;
}

export function activeFusionTrimExtendState(): FusionTrimExtendState | null {
  const session = activeSession();
  return session && session.state.tool ? session.state : null;
}

export function subscribeFusionTrimExtend(listener: () => void): () => void {
  subscribers.add(listener);
  return () => { subscribers.delete(listener); };
}

export function openFusionTrimExtend(tool: FusionTrimExtendTool, sketchId: CadSketchId | null | undefined): boolean {
  const session = activeSession();
  if (!session || session.pending || !sketchId) return false;
  const current = session.app.getDocument();
  if (current.kind !== 'part') return false;
  const sketch = current.sketches.find(item => item.id === sketchId);
  if (!sketch || !hasTrimExtendEligibleEntity(sketch, tool)) return false;
  updateSession(session, { tool, sketchId, busy: false, error: null, notice: null });
  return true;
}

export function toggleFusionTrimExtend(tool: FusionTrimExtendTool, sketchId: CadSketchId | null | undefined): void {
  const session = activeSession();
  if (!session || session.pending || !sketchId) return;
  if (session.state.tool === tool && session.state.sketchId === sketchId && !session.state.busy) {
    resetSession(session);
    return;
  }
  openFusionTrimExtend(tool, sketchId);
}

export function closeFusionTrimExtend(document?: Readonly<CadDocument> | null): void {
  const session = document === undefined ? activeSession() : sessionForDocument(document);
  if (!session || session.pending || session.state.busy || !session.state.tool) return;
  resetSession(session);
}

export function resetFusionTrimExtendForDocument(document: Readonly<CadDocument> | null | undefined): void {
  const session = sessionForDocument(document);
  if (session && !session.pending) resetSession(session);
}

export function syncFusionTrimExtendContext(
  document: Readonly<CadDocument> | null | undefined,
  context: FusionTrimExtendContext,
): void {
  if (!document) return;
  const session = sessionForDocument(document);
  if (!session || !session.state.tool || session.pending || session.state.busy) return;
  const current = session.app.getDocument();
  if (current !== document && current.documentId !== document.documentId) { resetSession(session); return; }
  if (context.workspace !== 'sketch' || !context.activeSketchId
    || context.activeSketchId !== session.state.sketchId || context.activeCommand) {
    resetSession(session);
    return;
  }
  if (current.kind !== 'part' || !current.sketches.some(item => item.id === session.state.sketchId)) {
    resetSession(session);
  }
}

export function setFusionTrimExtendError(message: string | null): void {
  const session = activeSession();
  if (!session || !session.state.tool || session.pending) return;
  updateSession(session, { error: message, notice: message ? null : session.state.notice });
}

export async function executeFusionTrimExtendPick(
  entityId: CadSketchEntityId,
  point: readonly [number, number],
): Promise<CadCommandResult | null> {
  const session = activeSession();
  if (!session || !session.state.tool || !session.state.sketchId || session.pending || session.state.busy) return null;
  const tool = session.state.tool;
  const sketchId = session.state.sketchId;
  const current = session.app.getDocument();
  if (current.kind !== 'part') return null;
  const sketch = current.sketches.find(item => item.id === sketchId);
  if (!sketch?.entities.some(item => item.id === entityId)) {
    const message = 'Выбранный элемент эскиза недоступен';
    updateSession(session, { error: message, notice: null });
    return { ok: false, changed: false, error: { code: 'CAD_COMMAND_FAILED', message } };
  }
  const op = Symbol('fusion-trim-extend-op');
  session.pending = op;
  updateSession(session, { busy: true, error: null, notice: null });
  const payload = { sketchId, entityId, point: [point[0], point[1]] as readonly [number, number] };
  const command: CadCommand = tool === 'trim'
    ? { id: 'sketch.trim', payload }
    : { id: 'sketch.extend', payload };
  let result: CadCommandResult;
  try {
    result = await session.app.execute(command);
  } catch (error) {
    result = {
      ok: false, changed: false,
      error: { code: 'CAD_COMMAND_FAILED', message: error instanceof Error ? error.message : String(error) },
    };
  }
  if (session.pending === op) session.pending = null;
  if (session.state.tool !== tool || session.state.sketchId !== sketchId) return result;
  const document = session.app.getDocument();
  session.lastDocumentId = document.documentId;
  session.lastKind = document.kind;
  if (result.ok) {
    const warnings = result.warnings?.length ? ` ${result.warnings.join(' · ')}` : '';
    updateSession(session, {
      busy: false, error: null,
      notice: `${tool === 'trim' ? 'Обрезано' : 'Продлено'}${warnings}`,
    });
  } else {
    updateSession(session, {
      busy: false, notice: null,
      error: result.error?.message ?? (tool === 'trim' ? 'Не удалось обрезать элемент' : 'Не удалось продлить элемент'),
    });
  }
  return result;
}
