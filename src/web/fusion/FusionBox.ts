import type { CadApplication } from '../../contracts/application';
import type { CadCommandMap } from '../../contracts/commands';
import { boxAdditiveAvailability } from '../../application/commands/BoxFeature';

export type FusionBoxField = 'sizeX' | 'sizeY' | 'sizeZ';

export interface FusionBoxState {
  open: boolean;
  sizeX: number;
  sizeY: number;
  sizeZ: number;
  error: string | null;
  busy: boolean;
}

export const BOX_SIZE_MIN = 0.01;
export const BOX_SIZE_MAX = 100000;
const INITIAL: FusionBoxState = { open: false, sizeX: 60, sizeY: 40, sizeZ: 10, error: null, busy: false };

let application: CadApplication | null = null;
let state: FusionBoxState = INITIAL;
const subscribers = new Set<() => void>();

function update(patch: Partial<FusionBoxState>) {
  const next = { ...state, ...patch };
  if (JSON.stringify(next) === JSON.stringify(state)) return;
  state = next;
  for (const listener of subscribers) listener();
}

export function boxSizeError(sizeX: number, sizeY: number, sizeZ: number): string | null {
  return [sizeX, sizeY, sizeZ].every(n => Number.isFinite(n) && n >= BOX_SIZE_MIN && n <= BOX_SIZE_MAX)
    ? null
    : 'Размеры бруска должны быть от 0,01 до 100 000 мм';
}

export function setFusionBoxApplication(next: CadApplication | null): void {
  if (application === next) return;
  application = next;
  if (state.open || state.busy) update({ open: false, error: null, busy: false });
}

export function getFusionBoxState(): FusionBoxState {
  return state;
}

export function subscribeFusionBox(listener: () => void): () => void {
  subscribers.add(listener);
  return () => { subscribers.delete(listener); };
}

export function openFusionBox(): void {
  if (!application) return;
  const document = application.getDocument();
  if (document.kind !== 'part' || !boxAdditiveAvailability(document).enabled) return;
  update({ open: true, sizeX: 60, sizeY: 40, sizeZ: 10, error: null, busy: false });
}

export function closeFusionBox(): void {
  if (!state.open || state.busy) return;
  update({ open: false, error: null });
}

export function setFusionBoxField(field: FusionBoxField, value: number): void {
  if (state.busy) return;
  update({ [field]: value, error: null } as Partial<FusionBoxState>);
}

export async function commitFusionBox(): Promise<void> {
  const client = application;
  if (!client || state.busy) return;
  const invalid = boxSizeError(state.sizeX, state.sizeY, state.sizeZ);
  if (invalid) { update({ error: invalid }); return; }
  update({ busy: true, error: null });
  const report = (message: string) => {
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('asa-live-error', { detail: message }));
    return message;
  };
  try {
    const document = client.getDocument();
    if (document.kind !== 'part') throw new Error('Брусок доступен только для детали');
    const additive = document.sketches.length > 0 || document.bodies.length > 0 || document.features.length > 0 ||
      document.constraints.length > 0 || document.dimensions.length > 0 || document.stableReferences.length > 0;
    const payload: CadCommandMap['feature.box'] = {
      sizeX: state.sizeX, sizeY: state.sizeY, sizeZ: state.sizeZ,
      ...(additive ? { additive: true } : {}),
    };
    const created = await client.execute({ id: 'feature.box', payload });
    if (!created.ok) {
      update({ busy: false, error: report(created.error?.message ?? 'Не удалось создать брусок') });
      return;
    }
    const rebuilt = await client.execute({ id: 'document.rebuild', payload: {} });
    if (!rebuilt.ok) {
      if (client.discardLastChange) await client.discardLastChange();
      update({ busy: false, error: report(rebuilt.error?.message ?? 'Не удалось построить тело бруска') });
      return;
    }
    update({ open: false, busy: false, error: null });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    update({ busy: false, error: report(message) });
  }
}
