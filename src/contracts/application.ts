import type { CadCommand, CadCommandAvailability, CadCommandId, CadCommandResult } from './commands';
import type { CadDocument } from './document';
import type { CadObjectId, CadStableReferenceId } from './ids';
import type { CadReferenceCaptureRequest } from './runtime';

export type CadApplicationMode = 'idle' | 'command' | 'rebuilding' | 'error';

export interface CadSelectionItem {
  id: CadObjectId;
  kind: string;
}

export interface CadApplicationState {
  documentKind: CadDocument['kind'];
  mode: CadApplicationMode;
  activeCommandId?: CadCommandId;
  selection: CadSelectionItem[];
  canUndo: boolean;
  canRedo: boolean;
  dirty: boolean;
  recompute: {
    status: 'clean' | 'dirty' | 'running' | 'warning' | 'error';
    message?: string;
  };
}

export type CadApplicationListener = (state: Readonly<CadApplicationState>) => void;

/** Rollback metadata for the newest document/history frame. */
export interface CadHistoryRollback {
  undoLength: number;
  redoStack: CadDocument[];
  dirty: boolean;
  generation: number;
  capture?: boolean;
  captureRollback?: { redoStack: CadDocument[]; dirty: boolean };
}

/** Complete application snapshot for atomic rollback of a compound UI operation. */
export interface CadApplicationCheckpoint {
  document: CadDocument;
  undoStack: CadDocument[];
  redoStack: CadDocument[];
  lastRollback: CadHistoryRollback | null;
  documentGeneration: number;
  state: CadApplicationState;
}

/**
 * The permanent ASA UI talks only to this application-level boundary.
 * Implementations may use imported Toubkal/OpenCascade services behind adapters,
 * but those types must never leak through this interface.
 */
export interface CadApplication {
  getDocument(): Readonly<CadDocument>;
  getState(): Readonly<CadApplicationState>;
  getCommandAvailability(id: CadCommandId): CadCommandAvailability;
  execute(command: CadCommand): Promise<CadCommandResult>;
  /** Commit captured geometry references and the feature that consumes them in one undo step. */
  executeReferenced?(requests: CadReferenceCaptureRequest[], build: (refs: CadStableReferenceId[]) => CadCommand): Promise<CadCommandResult>;
  captureReference(request: CadReferenceCaptureRequest): Promise<CadStableReferenceId>;
  undo(): Promise<CadCommandResult>;
  redo(): Promise<CadCommandResult>;
  /** Roll back the newest committed frame without leaving redo history; restores the prior redo stack. */
  discardLastChange?(): Promise<CadCommandResult>;
  /** Capture document, history and state for exact multi-step rollback. */
  createCheckpoint?(): CadApplicationCheckpoint;
  /** Restore a checkpoint exactly and rebuild it; true only when the rebuilt model is valid. */
  restoreCheckpoint?(checkpoint: CadApplicationCheckpoint): Promise<boolean>;
  /** Accepted model volume from the runtime when available; null when no analysis exists. */
  getModelVolume?(): number | null;
  replaceDocument(document: CadDocument): Promise<void>;
  subscribe(listener: CadApplicationListener): () => void;
  dispose(): void;
}

export interface CadProjectLoadResult {
  document: CadDocument;
  revision: number;
  /** Portal labels are not document data and must never be copied into a draft. */
  projectTitle?: string;
  /** An in-memory migration needs one user-confirmed save before autosave. */
  requiresExplicitSave?: true;
}

/**
 * Host/persistence seam. Standalone mode can use IndexedDB/local files; ASA Lab
 * maps it to Project Core. Geometry computation is intentionally absent here.
 */
export interface CadProjectHost {
  load(): Promise<CadProjectLoadResult>;
  save(input: {
    document: CadDocument;
    baseRevision: number;
    mutationId: string;
  }): Promise<{ revision: number }>;
  saveSnapshot?(input: {
    imageDataUrl: string;
    sourceRevision: number;
  }): Promise<void>;
}
