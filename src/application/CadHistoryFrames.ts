import type { CadDocument } from '../contracts/document';

export interface CadLastRollback {
  undoLength: number;
  redoStack: CadDocument[];
  dirty: boolean;
  generation: number;
  capture?: boolean;
  captureRollback?: { redoStack: CadDocument[]; dirty: boolean };
}

export interface CadDiscardPlan {
  removeCount: 1 | 2;
  previousIndex: number;
  redoStack: CadDocument[];
  dirty: boolean;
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
