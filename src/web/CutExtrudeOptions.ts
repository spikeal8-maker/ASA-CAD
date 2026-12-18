import { useSyncExternalStore } from 'react';
import type { PartFeatureProfile } from './PartFeatureProfile';

export type CutExtrudeEnd = 'through-all' | 'blind';

export interface CutExtrudeOptionSnapshot {
  end: CutExtrudeEnd;
  distance: number;
  error: string | null;
}

const DEFAULTS: CutExtrudeOptionSnapshot = { end: 'through-all', distance: 5, error: null };

/**
 * Extrude and Cut share one PartFeatureProfile inside the frozen feature
 * controller. Keying these presentation options by that profile lets the
 * Fusion Cut panel edit the real feature.cutExtrude payload without a second
 * document state or a parallel command handler.
 */
export class CutExtrudeOptionStore {
  private value: CutExtrudeOptionSnapshot = { ...DEFAULTS };
  private readonly listeners = new Set<() => void>();

  getSnapshot = (): CutExtrudeOptionSnapshot => this.value;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  set(patch: Partial<CutExtrudeOptionSnapshot>): void {
    const next = { ...this.value, ...patch };
    if (next.end === this.value.end && Object.is(next.distance, this.value.distance) && next.error === this.value.error) return;
    this.value = next;
    for (const listener of this.listeners) listener();
  }

  reset(): void {
    this.set({ ...DEFAULTS });
  }
}

const stores = new WeakMap<PartFeatureProfile, CutExtrudeOptionStore>();

export function cutExtrudeOptionStore(profile: PartFeatureProfile): CutExtrudeOptionStore {
  let store = stores.get(profile);
  if (!store) {
    store = new CutExtrudeOptionStore();
    stores.set(profile, store);
  }
  return store;
}

export function useCutExtrudeOptions(profile: PartFeatureProfile) {
  const store = cutExtrudeOptionStore(profile);
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  return { ...snapshot, store };
}

export function cutExtrudeValidation(end: CutExtrudeEnd, distance: number): string | null {
  if (end !== 'blind') return null;
  return Number.isFinite(distance) && distance > 0
    ? null
    : 'Глубина выреза должна быть больше 0';
}
