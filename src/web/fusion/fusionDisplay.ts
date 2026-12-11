/**
 * Fusion display settings (grid and plane highlighting), presentation-only.
 *
 * Mirrors the Fusion 360 Navigation Bar model: the Layout Grid is a display
 * effect with Adaptive/Fixed spacing, and origin planes only highlight while a
 * command asks to pick one. State lives outside React so the WebGL reference
 * layer and the DOM menus stay one source of truth.
 */

export interface FusionDisplayState {
  /** Layout Grid visibility (Display Settings / Grid and Snaps). */
  gridVisible: boolean;
  /** Adaptive spacing follows the model size; Fixed uses gridMajor/gridSubdivisions. */
  gridMode: 'adaptive' | 'fixed';
  /** Major spacing in millimetres for Fixed mode. */
  gridMajor: number;
  /** Minor subdivisions between major lines for Fixed mode. */
  gridSubdivisions: number;
  /**
   * True while a command asks for a sketch plane. Hidden origin planes never
   * highlight on plain hover in the model workspace (Fusion parity).
   */
  planePickActive: boolean;
}

const STORAGE_KEY = 'asa-cad-fusion-display';
const DEFAULTS: FusionDisplayState = { gridVisible: true, gridMode: 'adaptive', gridMajor: 10, gridSubdivisions: 5, planePickActive: false };

function load(): FusionDisplayState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULTS };
    const saved = JSON.parse(raw) as Partial<FusionDisplayState>;
    return {
      gridVisible: typeof saved.gridVisible === 'boolean' ? saved.gridVisible : DEFAULTS.gridVisible,
      gridMode: saved.gridMode === 'fixed' ? 'fixed' : 'adaptive',
      gridMajor: Number.isFinite(saved.gridMajor) && (saved.gridMajor as number) >= 1 ? (saved.gridMajor as number) : DEFAULTS.gridMajor,
      gridSubdivisions: Number.isInteger(saved.gridSubdivisions) && (saved.gridSubdivisions as number) >= 1 && (saved.gridSubdivisions as number) <= 20 ? (saved.gridSubdivisions as number) : DEFAULTS.gridSubdivisions,
      planePickActive: false,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

let state: FusionDisplayState = load();
const listeners = new Set<() => void>();

export function getFusionDisplay(): FusionDisplayState {
  return state;
}

export function subscribeFusionDisplay(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setFusionDisplay(patch: Partial<Omit<FusionDisplayState, 'planePickActive'>>): void {
  state = { ...state, ...patch };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ gridVisible: state.gridVisible, gridMode: state.gridMode, gridMajor: state.gridMajor, gridSubdivisions: state.gridSubdivisions }));
  } catch {
    // Storage is optional; the in-memory state still drives the canvas.
  }
  listeners.forEach((listener) => listener());
}

/** Command-scoped: never persisted. */
export function setPlanePickActive(active: boolean): void {
  if (state.planePickActive === active) return;
  state = { ...state, planePickActive: active };
  listeners.forEach((listener) => listener());
}
