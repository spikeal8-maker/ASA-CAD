import type { CadApplication } from '../../contracts/application';
import type { CadDocument } from '../../contracts/document';
import type { CadViewportPick } from '../../contracts/render';

export interface FusionChamferSnapshot {
  distance: number;
  error: string | null;
  busy: boolean;
}

const INITIAL: FusionChamferSnapshot = { distance: 1, error: null, busy: false };
let state: FusionChamferSnapshot = { ...INITIAL };
const listeners = new Set<() => void>();

function update(patch: Partial<FusionChamferSnapshot>): void {
  const next = { ...state, ...patch };
  if (Object.is(next.distance, state.distance) && next.error === state.error && next.busy === state.busy) return;
  state = next;
  for (const listener of [...listeners]) listener();
}

export const fusionChamferStore = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
  snapshot: (): FusionChamferSnapshot => state,
  setDistance(value: number): void { update({ distance: value, error: null }); },
  setError(error: string | null): void { update({ error }); },
  setBusy(busy: boolean): void { update({ busy }); },
  begin(): void { update({ error: null, busy: false }); },
  finish(): void { update({ error: null, busy: false }); },
  fail(error: string): void { update({ error, busy: false }); },
  cancel(): void { update({ error: null, busy: false }); },
  reset(): void { update({ ...INITIAL }); },
};

export interface FusionChamferBridge {
  app: CadApplication;
  document: Readonly<CadDocument>;
  selectedPick: CadViewportPick | null;
  begin(): void;
  cancel(): void;
  commit(): Promise<void>;
}

let activeBridge: FusionChamferBridge | null = null;
let activeToken: symbol | null = null;

export function registerFusionChamferBridge(token: symbol, bridge: FusionChamferBridge): void {
  activeBridge = bridge;
  activeToken = token;
}

export function unregisterFusionChamferBridge(token: symbol): void {
  if (activeToken !== token) return;
  activeBridge = null;
  activeToken = null;
}

export function activeFusionChamferBridge(): FusionChamferBridge | null {
  return activeBridge;
}

export function beginFusionChamfer(): void {
  activeBridge?.begin();
}

export function commitFusionChamfer(): Promise<void> | undefined {
  return activeBridge?.commit();
}

export function resetFusionChamferCommand(): void {
  fusionChamferStore.cancel();
  activeBridge?.cancel();
}
