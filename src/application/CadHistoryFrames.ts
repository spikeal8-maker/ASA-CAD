import type {
  CadApplicationCheckpoint, CadApplicationState, CadHistoryRollback,
} from '../contracts/application';
import type { CadDocument } from '../contracts/document';
import type { CadRuntimeAdapter } from '../contracts/runtime';

export type CadLastRollback = CadHistoryRollback;

export interface CadCheckpointHost {
  document: CadDocument;
  undoStack: CadDocument[];
  redoStack: CadDocument[];
  lastRollback: CadLastRollback | null;
  documentGeneration: number;
  requestEpoch: number;
  state: CadApplicationState;
}

export interface CadDiscardPlan {
  removeCount: 1 | 2;
  previousIndex: number;
  redoStack: CadDocument[];
  dirty: boolean;
}

/** Deep snapshot so later mutations cannot alter a captured checkpoint. */
export function captureCheckpoint(host: CadCheckpointHost): CadApplicationCheckpoint {
  return structuredClone({
    document: host.document,
    undoStack: host.undoStack,
    redoStack: host.redoStack,
    lastRollback: host.lastRollback,
    documentGeneration: host.documentGeneration,
    state: host.state,
  });
}

/** Restores document, history and state exactly; callers rebuild and publish afterward. */
export function applyCheckpoint(host: CadCheckpointHost, checkpoint: CadApplicationCheckpoint): void {
  const restored = structuredClone(checkpoint);
  host.requestEpoch++;
  host.document = restored.document;
  host.undoStack = restored.undoStack;
  host.redoStack = restored.redoStack;
  host.lastRollback = restored.lastRollback;
  host.documentGeneration = restored.documentGeneration;
  host.state = restored.state;
}

/** Reads accepted analysis volume from a runtime without leaking kernel types. */
export function runtimeVolume(runtime: CadRuntimeAdapter): number | null {
  const reader = runtime as CadRuntimeAdapter & { getLastAnalysis?: () => { volume?: number } | null };
  const volume = typeof reader.getLastAnalysis === 'function' ? reader.getLastAnalysis()?.volume : undefined;
  return typeof volume === 'number' && Number.isFinite(volume) ? volume : null;
}

/** captureReference appends the chosen face/edge. Only pair its frame with
 * the command that actually used that ID. A later history edit may fail
 * independently while the selected geometry must remain available. */
function consumesCapture(before: CadDocument, after: CadDocument): boolean {
  if (before.kind !== 'part' || after.kind !== 'part') return false;
  const id = before.stableReferences.at(-1)?.id;
  return !!id && (after.sketches.some(s => s.support === id)
    || after.features.some(f => f.inputReferences?.includes(id)));
}

/** Pushes one undo frame and its rollback metadata; capture frames keep the prior command mode. */
export function pushRollbackFrame(host: CadCheckpointHost, before: CadDocument, capture = false): void {
  const redoBefore = host.redoStack;
  const dirtyBefore = host.state.dirty;
  const prior = host.lastRollback?.capture && !capture && consumesCapture(before, host.document)
    ? host.lastRollback : null;
  host.undoStack.push(before);
  host.redoStack = [];
  const frame = recordRollbackFrame(
    host.undoStack.length, redoBefore, dirtyBefore, host.documentGeneration + 1, prior, capture,
  );
  host.documentGeneration = frame.generation;
  host.lastRollback = frame.rollback;
  host.state = {
    ...host.state,
    dirty: true,
    canUndo: true,
    canRedo: false,
    ...(capture ? {} : { mode: 'idle' as const, recompute: { status: 'dirty' as const } }),
  };
}

/** Builds the rollback metadata for an already-pushed undo frame; links capture+command for atomic discard. */
export function recordRollbackFrame(
  undoLength: number,
  redoStack: CadDocument[],
  dirty: boolean,
  generation: number,
  prior: CadLastRollback | null,
  capture = false,
): { rollback: CadLastRollback; generation: number } {
  const captureRollback = !capture && prior?.capture === true && prior.undoLength === undoLength - 1
    && prior.generation === generation - 1
    ? { redoStack: prior.redoStack, dirty: prior.dirty }
    : undefined;
  return {
    generation,
    rollback: {
      undoLength,
      redoStack,
      dirty,
      generation,
      ...(capture ? { capture: true } : {}),
      ...(captureRollback ? { captureRollback } : {}),
    },
  };
}

/** Resolves the single frame or linked capture+command pair that `discardLastChange` must remove. */
export function planRollbackDiscard(
  rollback: CadLastRollback | null,
  undoLength: number,
  generation: number,
): CadDiscardPlan | null {
  if (!rollback || !undoLength || undoLength !== rollback.undoLength || generation !== rollback.generation) return null;
  const capture = rollback.captureRollback;
  const removeCount = capture ? 2 : 1;
  const previousIndex = undoLength - removeCount;
  if (previousIndex < 0) return null;
  return {
    removeCount,
    previousIndex,
    redoStack: capture ? capture.redoStack : rollback.redoStack,
    dirty: capture ? capture.dirty : rollback.dirty,
  };
}
