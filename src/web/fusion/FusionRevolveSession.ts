import type { CadApplication } from '../../contracts/application';
import type { CadRevolveAxis } from '../../contracts/commands';
import type { CadDocument, CadPartDocument, CadSketch } from '../../contracts/document';
import type { CadSketchId } from '../../contracts/ids';
import { analyzeSketchProfile } from '../../application/SketchProfile';
import { featureProfileSketch, type FeatureAvailability } from '../PartFeatureAvailability';

export type FusionRevolveOperation = 'add' | 'cut';
export type FusionRevolveWorkspace = 'solid' | 'sketch';

export interface FusionRevolveState {
  open: boolean;
  operation: FusionRevolveOperation;
  sketchId: CadSketchId | null;
  axis: CadRevolveAxis;
  angle: number;
  reverse: boolean;
  error: string | null;
  busy: boolean;
}

export const FUSION_REVOLVE_DEFAULT_ANGLE = 360;
const CLOSED: FusionRevolveState = {
  open: false, operation: 'add', sketchId: null, axis: 'horizontal',
  angle: FUSION_REVOLVE_DEFAULT_ANGLE, reverse: false, error: null, busy: false,
};

interface OpenedRevolve {
  app: CadApplication;
  document: Readonly<CadDocument>;
  documentId: string;
  sketchId: CadSketchId;
}

export interface RevolveSession {
  app: CadApplication;
  state: FusionRevolveState;
  opened: OpenedRevolve | null;
  lastDocument: Readonly<CadDocument> | null;
  pending: symbol | null;
  rollingBack: boolean;
  owners: Set<symbol>;
}

const sessions = new Map<CadApplication, RevolveSession>();
const registrations: Array<{ token: symbol; app: CadApplication }> = [];
const subscribers = new Set<() => void>();

function notify(): void {
  for (const listener of [...subscribers]) listener();
}

export function updateSession(session: RevolveSession, patch: Partial<FusionRevolveState>): void {
  const next = { ...session.state, ...patch };
  if (JSON.stringify(next) === JSON.stringify(session.state)) return;
  session.state = next;
  notify();
}

export function resetSession(session: RevolveSession): void {
  session.opened = null;
  updateSession(session, CLOSED);
}

function getSession(app: CadApplication): RevolveSession {
  let session = sessions.get(app);
  if (!session) {
    session = { app, state: CLOSED, opened: null, lastDocument: null, pending: null, rollingBack: false, owners: new Set() };
    sessions.set(app, session);
  }
  return session;
}

export function activeSession(): RevolveSession | null {
  for (let index = registrations.length - 1; index >= 0; index--) {
    const session = sessions.get(registrations[index].app);
    if (session && session.owners.size > 0) return session;
  }
  return null;
}

export function sessionForDocument(document: Readonly<CadDocument> | null | undefined): RevolveSession | null {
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

function openSessionFor(document: Readonly<CadDocument> | null | undefined): RevolveSession | null {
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

export function matchesOpened(session: RevolveSession, document: Readonly<CadDocument> | null): boolean {
  return !!document && document.kind === 'part' && session.opened !== null &&
    session.opened.app === session.app && session.opened.document === document &&
    session.opened.documentId === document.documentId && session.app.getDocument() === document;
}

export interface RevolveAvailability extends FeatureAvailability {
  sketch?: Readonly<CadSketch>;
}

/** Shared profile admission for the action catalog and the Fusion Revolve panel. */
export function revolveAvailability(
  part: Readonly<CadPartDocument> | null | undefined,
  activeSketch: Readonly<CadSketch> | null | undefined,
  activeSketchId: CadSketchId | null | undefined,
  cut: boolean,
): RevolveAvailability {
  if (!part) {
    return {
      enabled: false,
      reason: cut ? 'Вырезание вращением доступно только для детали' : 'Элемент вращения доступен только для детали',
    };
  }
  if (activeSketchId || activeSketch) return { enabled: false, reason: 'Завершите редактирование эскиза' };
  if (cut && part.bodies.length === 0) return { enabled: false, reason: 'Сначала постройте тело' };
  const sketch = featureProfileSketch(part, activeSketch ?? null);
  if (!sketch) return { enabled: false, reason: 'Создайте и завершите эскиз с замкнутым контуром' };
  const analysis = analyzeSketchProfile(sketch);
  if (!analysis.ok) return { enabled: false, reason: analysis.reason };
  return { enabled: true, sketch };
}

/** Field-level validation for the live panel; runtime failures are kept separately in state.error. */
export function revolveStateError(
  part: Readonly<CadPartDocument> | null | undefined,
  state: FusionRevolveState,
): string | null {
  if (!(Number.isFinite(state.angle) && state.angle > 0 && state.angle <= 360)) {
    return 'Угол вращения должен быть больше 0° и не превышать 360°.';
  }
  if (state.operation === 'cut' && (!part || part.bodies.length === 0)) return 'Сначала постройте тело';
  const sketch = part?.sketches.find((item) => item.id === state.sketchId);
  if (!sketch) return 'Эскиз профиля недоступен';
  const axis = state.axis;
  if (typeof axis === 'object') {
    const entity = sketch.entities.find((item) => item.id === axis.entityId);
    if (!entity || entity.type !== 'line') return 'Ось вращения должна ссылаться на отрезок выбранного эскиза.';
    const dx = entity.data.to[0] - entity.data.from[0];
    const dy = entity.data.to[1] - entity.data.from[1];
    if (!(Math.hypot(dx, dy) > 1e-9)) return 'Ось вращения не может иметь нулевую длину.';
  }
  return null;
}

/**
 * Registers one mounted application session. Cleanup is owner-checked so an
 * unmounting session never clears another session's registration or state;
 * replacing the document inside the same app resets only that session.
 */
export function registerFusionRevolveApplication(app: CadApplication): () => void {
  const token = Symbol('fusion-revolve-owner');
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
    const index = registrations.findIndex((entry) => entry.token === token);
    if (index >= 0) registrations.splice(index, 1);
    if (session.owners.size === 0) {
      resetSession(session);
      if (sessions.get(app) === session) sessions.delete(app);
    }
    notify();
  };
}

export function getFusionRevolveStateFor(document: Readonly<CadDocument> | null): FusionRevolveState {
  const session = sessionForDocument(document);
  if (!session) return CLOSED;
  if (session.state.open && !matchesOpened(session, document)) return CLOSED;
  return session.state;
}

export function subscribeFusionRevolve(listener: () => void): () => void {
  subscribers.add(listener);
  return () => { subscribers.delete(listener); };
}

export function openFusionRevolve(
  operation: FusionRevolveOperation,
  document?: Readonly<CadDocument> | null,
): void {
  const session = openSessionFor(document);
  if (!session || session.pending) return;
  const current = session.app.getDocument();
  if (current.kind !== 'part' || (document && current !== document)) return;
  const availability = revolveAvailability(current, null, null, operation === 'cut');
  if (!availability.enabled || !availability.sketch) return;
  session.lastDocument = current;
  session.opened = { app: session.app, document: current, documentId: current.documentId, sketchId: availability.sketch.id };
  updateSession(session, {
    open: true, operation, sketchId: availability.sketch.id, axis: 'horizontal',
    angle: FUSION_REVOLVE_DEFAULT_ANGLE, reverse: false, error: null, busy: false,
  });
}

export function closeFusionRevolve(document?: Readonly<CadDocument> | null): void {
  const session = document === undefined ? activeSession() : sessionForDocument(document);
  if (!session || !session.state.open || session.state.busy || session.pending) return;
  resetSession(session);
}

export function resetFusionRevolveForDocument(document: Readonly<CadDocument> | null | undefined): void {
  if (!document) return;
  const session = sessionForDocument(document);
  if (session && !session.pending) resetSession(session);
}

export function syncFusionRevolveContext(
  document: Readonly<CadDocument> | null,
  context: { activeCommand?: string | null; workspace?: FusionRevolveWorkspace; activeSketchId?: CadSketchId | null },
): void {
  if (!document) return;
  const session = sessionForDocument(document);
  if (!session || (!session.state.open && !session.opened) || session.pending || session.state.busy) return;
  const current = session.app.getDocument();
  if (!matchesOpened(session, document) || document !== current || document.kind !== 'part' ||
      (context.workspace ?? 'solid') !== 'solid' || context.activeCommand || context.activeSketchId) {
    resetSession(session);
    return;
  }
  const sketch = document.sketches.find((item) => item.id === session.opened!.sketchId);
  if (!sketch || !analyzeSketchProfile(sketch).ok ||
      (session.state.operation === 'cut' && document.bodies.length === 0)) {
    resetSession(session);
    return;
  }
  const stateError = revolveStateError(document, session.state);
  const axisMissing = typeof session.state.axis === 'object' &&
    stateError === 'Ось вращения должна ссылаться на отрезок выбранного эскиза.';
  if (axisMissing || stateError === 'Эскиз профиля недоступен' || stateError === 'Ось вращения не может иметь нулевую длину.') {
    resetSession(session);
    return;
  }
  if (session.state.sketchId !== sketch.id) updateSession(session, { sketchId: sketch.id });
}

function editableSession(document: Readonly<CadDocument> | null | undefined): RevolveSession | null {
  const session = document === undefined ? activeSession() : sessionForDocument(document);
  if (!session || !session.state.open || !session.opened || session.pending || session.state.busy) return null;
  return matchesOpened(session, session.app.getDocument()) ? session : null;
}

export function setFusionRevolveOperation(
  document: Readonly<CadDocument> | null | undefined,
  operation: FusionRevolveOperation,
): void {
  const session = editableSession(document);
  if (!session) return;
  const part = session.app.getDocument();
  if (operation === 'cut' && (part.kind !== 'part' || part.bodies.length === 0)) return;
  updateSession(session, { operation, error: null });
}

export function setFusionRevolveAxis(
  document: Readonly<CadDocument> | null | undefined,
  axis: CadRevolveAxis,
): void {
  const session = editableSession(document);
  if (!session) return;
  updateSession(session, { axis: typeof axis === 'object' ? { entityId: axis.entityId } : axis, error: null });
}

export function setFusionRevolveAngle(document: Readonly<CadDocument> | null | undefined, angle: number): void {
  const session = editableSession(document);
  if (!session) return;
  updateSession(session, { angle, error: null });
}

export function setFusionRevolveReverse(document: Readonly<CadDocument> | null | undefined, reverse: boolean): void {
  const session = editableSession(document);
  if (!session) return;
  updateSession(session, { reverse, error: null });
}
