import { useSyncExternalStore } from 'react';
import type { CadApplication, CadApplicationState } from '../../contracts/application';
import type { CadDocument, CadPartDocument } from '../../contracts/document';
import type { CadMeasurementAdapter } from '../../contracts/measurement';

export type MeasureLoadState<T> =
  | { status: 'loading' }
  | { status: 'empty'; reason: string }
  | { status: 'error'; message: string }
  | { status: 'ready'; result: T };

export interface MeasureKeyedState<T> {
  key: string;
  state: MeasureLoadState<T>;
}

export function documentMeasurementKey(document: Readonly<CadPartDocument> | null): string {
  if (!document) return '';
  return JSON.stringify([
    document.documentId, document.units, document.variables,
    document.sketches, document.constraints, document.dimensions,
    document.features, document.bodies, document.stableReferences,
  ]);
}

// UI presentation state only: the measurement engine and document remain in
// the existing CadApplication/runtime owners registered below.

/** Presentation-only open state for the Fusion Measure dialog. */
let open = false;
const panelListeners = new Set<() => void>();

function notifyPanel() {
  for (const listener of panelListeners) listener();
}

export const fusionMeasurePanel = {
  isOpen: () => open,
  subscribe(listener: () => void) {
    panelListeners.add(listener);
    return () => { panelListeners.delete(listener); };
  },
  open() {
    if (open) return;
    open = true;
    notifyPanel();
  },
  close() {
    if (!open) return;
    open = false;
    notifyPanel();
  },
  toggle() {
    open = !open;
    notifyPanel();
  },
};

export interface FusionMeasureHostSnapshot {
  adapter: CadMeasurementAdapter;
  app: CadApplication;
  state: Readonly<CadApplicationState>;
  registrationId: number;
  documentEpoch: number;
  revision: number;
}

interface HostRecord {
  id: number;
  adapter: CadMeasurementAdapter;
  app: CadApplication;
  cleanup: () => void;
}

let current: HostRecord | null = null;
let snapshot: FusionMeasureHostSnapshot | null = null;
let nextRegistrationId = 0;
let hostRevision = 0;
const hostListeners = new Set<() => void>();

function notifyHost() {
  for (const listener of hostListeners) listener();
}

/**
 * Registers the one existing application/runtime pair per editor session.
 * Unmount, session replacement and document replacement close/reset the panel.
 */
export function registerFusionMeasureHost(
  adapter: CadMeasurementAdapter,
  app: CadApplication,
): () => void {
  if (current) current.cleanup();
  let active = true;
  let document: Readonly<CadDocument> = app.getDocument();
  let documentEpoch = 0;
  const registrationId = ++nextRegistrationId;
  const record: HostRecord = { id: registrationId, adapter, app, cleanup: () => {} };
  const publish = (state: Readonly<CadApplicationState>) => {
    if (!active) return;
    const next = app.getDocument();
    const replaced = next !== document && (next.documentId !== document.documentId
      || next.kind !== document.kind
      || (!state.dirty && !state.canUndo && !state.canRedo));
    document = next;
    if (replaced) {
      documentEpoch += 1;
      fusionMeasurePanel.close();
    }
    snapshot = {
      adapter, app, state, registrationId, documentEpoch, revision: ++hostRevision,
    };
    notifyHost();
  };
  const unsubscribe = app.subscribe(publish);
  const cleanup = () => {
    if (!active) return;
    active = false;
    unsubscribe();
    if (current === record) {
      current = null;
      snapshot = null;
      fusionMeasurePanel.close();
      notifyHost();
    }
  };
  record.cleanup = cleanup;
  current = record;
  fusionMeasurePanel.close();
  publish(app.getState());
  return cleanup;
}

export function getFusionMeasureHost(): FusionMeasureHostSnapshot | null {
  return snapshot;
}

export function subscribeFusionMeasureHost(listener: () => void) {
  hostListeners.add(listener);
  return () => { hostListeners.delete(listener); };
}

function noopSubscribe(): () => void { return () => {}; }
function noHost(): FusionMeasureHostSnapshot | null { return null; }

export function useFusionMeasureHost(enabled = true): FusionMeasureHostSnapshot | null {
  return useSyncExternalStore(
    enabled ? subscribeFusionMeasureHost : noopSubscribe,
    enabled ? getFusionMeasureHost : noHost,
    enabled ? getFusionMeasureHost : noHost,
  );
}
