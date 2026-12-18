import type { CadApplication } from '../../contracts/application';
import type { CadDocument } from '../../contracts/document';
import type { CadViewportPick } from '../../contracts/render';
import type {
  CadSolidEdgeResult,
  CadSolidFaceResult,
  CadSolidTopologySignature,
} from '../../contracts/measurement';

export type FusionMeasureMode = 'none' | 'edge' | 'face';

export interface FusionMeasureError {
  code?: string;
  message: string;
}

export type FusionMeasureSolidResult = CadSolidEdgeResult | CadSolidFaceResult;

export interface FusionMeasureEdgeAreaSnapshot {
  mode: FusionMeasureMode;
  loading: boolean;
  error: FusionMeasureError | null;
  result: FusionMeasureSolidResult | null;
  signature: CadSolidTopologySignature | null;
}

const INITIAL: FusionMeasureEdgeAreaSnapshot = {
  mode: 'none',
  loading: false,
  error: null,
  result: null,
  signature: null,
};

let state: FusionMeasureEdgeAreaSnapshot = INITIAL;
const listeners = new Set<() => void>();

function update(patch: Partial<FusionMeasureEdgeAreaSnapshot>): void {
  const next = { ...state, ...patch };
  if (next.mode === state.mode && next.loading === state.loading && next.error === state.error
    && next.result === state.result && next.signature === state.signature) return;
  state = next;
  for (const listener of [...listeners]) listener();
}

export const fusionMeasureEdgeAreaStore = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
  snapshot: (): FusionMeasureEdgeAreaSnapshot => state,
  begin(mode: Exclude<FusionMeasureMode, 'none'>): void {
    update({ mode, loading: false, error: null, result: null, signature: null });
  },
  loading(keepSignature: boolean): void {
    update({
      loading: true,
      error: null,
      result: null,
      signature: keepSignature ? state.signature : null,
    });
  },
  setResult(result: FusionMeasureSolidResult): void {
    update({ loading: false, error: null, result, signature: result.signature });
  },
  fail(error: FusionMeasureError): void {
    update({ loading: false, error, result: null });
  },
  cancel(): void {
    update({ mode: 'none', loading: false, error: null, result: null, signature: null });
  },
  reset(): void {
    update({ ...INITIAL });
  },
};

const FAILURE_MESSAGES: Readonly<Record<string, string>> = {
  MEASURE_NO_MODEL: 'В модели нет построенного тела для измерения.',
  MEASURE_RECOMPUTE_FAILED: 'Не удалось перестроить модель для измерения.',
  MEASURE_INVALID_PICK: 'Точка выбора не лежит на ребре или грани текущей модели.',
  MEASURE_INVALID_SIGNATURE: 'Некорректная ссылка на геометрию для измерения.',
  MEASURE_EDGE_NOT_FOUND: 'Ребро не найдено в текущей модели.',
  MEASURE_EDGE_AMBIGUOUS: 'Ссылка на ребро неоднозначна в текущей модели.',
  MEASURE_EDGE_CHANGED: 'Ребро изменилось сверх допуска стабильной ссылки.',
  MEASURE_FACE_NOT_FOUND: 'Грань не найдена в текущей модели.',
  MEASURE_FACE_AMBIGUOUS: 'Ссылка на грань неоднозначна в текущей модели.',
  MEASURE_FACE_CHANGED: 'Грань изменилась сверх допуска стабильной ссылки.',
};

/** Maps structural failure codes to honest Russian messages without runtime imports. */
export function fusionMeasureFailure(error: unknown): FusionMeasureError {
  const raw = error !== null && typeof error === 'object'
    ? error as { code?: unknown; name?: unknown; message?: unknown }
    : null;
  const code = typeof raw?.code === 'string' ? raw.code : undefined;
  if (code && FAILURE_MESSAGES[code]) return { code, message: FAILURE_MESSAGES[code] };
  const text = error instanceof Error ? error.message : String(error);
  if (raw?.name === 'CadSolidMeasurementError') {
    return { code, message: text ? `Не удалось выполнить измерение: ${text}` : 'Не удалось выполнить измерение.' };
  }
  return { code, message: text || 'Не удалось выполнить измерение.' };
}

export interface FusionMeasureEdgeAreaBridge {
  app: CadApplication;
  document: Readonly<CadDocument>;
  selectedPick: CadViewportPick | null;
  begin(mode: Exclude<FusionMeasureMode, 'none'>): void;
  cancel(): void;
}

let activeBridge: FusionMeasureEdgeAreaBridge | null = null;
let activeToken: symbol | null = null;

export function registerFusionMeasureEdgeAreaBridge(token: symbol, bridge: FusionMeasureEdgeAreaBridge): void {
  activeBridge = bridge;
  activeToken = token;
}

export function unregisterFusionMeasureEdgeAreaBridge(token: symbol): void {
  if (activeToken !== token) return;
  activeBridge = null;
  activeToken = null;
}

export function activeFusionMeasureEdgeAreaBridge(): FusionMeasureEdgeAreaBridge | null {
  return activeBridge;
}

export function beginFusionMeasureEdgeArea(mode: Exclude<FusionMeasureMode, 'none'>): void {
  activeBridge?.begin(mode);
}

export function resetFusionMeasureCommand(): void {
  activeBridge?.cancel();
  fusionMeasureEdgeAreaStore.cancel();
}
