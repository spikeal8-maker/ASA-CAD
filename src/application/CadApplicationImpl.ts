import type {
  CadApplication,
  CadApplicationListener,
  CadApplicationState,
} from '../contracts/application';
import type {
  CadCommand,
  CadCommandAvailability,
  CadCommandId,
  CadCommandResult,
} from '../contracts/commands';
import type {
  CadDocument,
  CadPartDocument,
  CadStableReference,
} from '../contracts/document';
import type {
  CadStableReferenceId,
} from '../contracts/ids';
import { createCadId } from '../contracts/ids';
import type { CadReferenceCaptureRequest, CadRuntimeAdapter, CadRuntimeRequest } from '../contracts/runtime';
import { errorResult, recomputeOutcome, recomputeFailure, supersededResult } from './CadCommandOutcome';
import {
  applySketchGrowthCommand,
  getSketchGrowthCommandAvailability,
  isSketchGrowthCommand,
  isSketchGrowthCommandId,
} from './commands/SketchCommandHandlers';

import type {CadSketchSolverAdapter} from '../contracts/sketchSolver';
import {drawingChange,needsCore} from './commands/DrawingChange';
import { applyDocumentEdit, editAvailability, isEditId, isEdit } from './commands/DocumentEdits';
import { applyFeature, featureAvailability, featureExecutionAvailability } from './commands/PartFeatures';

function cloneDocument<T extends CadDocument>(document: T): T {
  return structuredClone(document);
}

export class CadApplicationImpl implements CadApplication {
  private document: CadDocument;
  private readonly runtime: CadRuntimeAdapter;
  private readonly listeners = new Set<CadApplicationListener>();
  private undoStack: CadDocument[] = [];
  private redoStack: CadDocument[] = [];
  private disposed = false;
  private documentGeneration = 0;
  private rebuildRequest = 0;
  private lastRollback: {
    undoLength: number;
    redoStack: CadDocument[];
    dirty: boolean;
    generation: number;
    capture?: boolean;
    captureRollback?: { redoStack: CadDocument[]; dirty: boolean };
  } | null = null;
  private state: CadApplicationState;

  constructor(document: CadDocument, runtime: CadRuntimeAdapter, private readonly drawingSolver?:CadSketchSolverAdapter) {
    this.document = cloneDocument(document);
    this.runtime = runtime;
    this.state = {
      documentKind: document.kind,
      mode: 'idle',
      selection: [],
      canUndo: false,
      canRedo: false,
      dirty: false,
      recompute: { status: 'dirty' },
    };
  }

  getDocument(): Readonly<CadDocument> {
    return this.document;
  }

  getState(): Readonly<CadApplicationState> {
    return this.state;
  }

  getCommandAvailability(id: CadCommandId): CadCommandAvailability {
    if (this.disposed) return { enabled: false, reason: 'Application is disposed' };

    if (isEditId(id)) return editAvailability(this.document.kind, id);
    if (id === 'document.rebuild') return { enabled: true };
    if (this.document.kind !== 'part') {
      return { enabled: false, reason: 'Command requires a Part document' };
    }

    const part = this.document;
    if (isSketchGrowthCommandId(id)) {
      return getSketchGrowthCommandAvailability(part, id);
    }

    return featureAvailability(part, id);
  }

  async execute(command: CadCommand): Promise<CadCommandResult> {
    this.assertAlive();
    const availability = command.id === 'feature.box' && command.payload.additive === true && this.document.kind === 'part'
      ? featureExecutionAvailability(this.document, command)
      : this.getCommandAvailability(command.id);
    if (!availability.enabled) {
      return {
        ok: false,
        changed: false,
        error: {
          code: 'CAD_COMMAND_DISABLED',
          message: availability.reason ?? `Command ${command.id} is disabled`,
        },
      };
    }

    if (command.id === 'document.rebuild') {
      return this.recompute();
    }

    const before = cloneDocument(this.document);
    let result: CadCommandResult;
    try {
      if((command.id==='draft.batch'||command.id==='draft.update')&&
        (this.document.kind==='drawing'||this.document.kind==='fragment')&&needsCore(this.document,command)){
        const owner=this.documentRequest();
        await this.drawingSolver?.init();
        this.assertCurrent(owner);
      }
      result = this.applyDocumentCommand(command);
    } catch (error) {
      if (!isEdit(command)) this.document = before;
      return errorResult(error);
    }
    if (!result.changed) return result;

    const redoBefore = this.redoStack;
    const dirtyBefore = this.state.dirty;
    const prior = this.lastRollback;
    const captureRollback = prior?.capture === true && prior.undoLength === this.undoStack.length
      && prior.generation === this.documentGeneration
      ? { redoStack: prior.redoStack, dirty: prior.dirty }
      : undefined;
    this.documentGeneration++;
    this.undoStack.push(before);
    this.redoStack = [];
    this.lastRollback = {
      undoLength: this.undoStack.length,
      redoStack: redoBefore,
      dirty: dirtyBefore,
      generation: this.documentGeneration,
      captureRollback,
    };
    this.state = {
      ...this.state,
      dirty: true,
      mode: 'idle',
      recompute: { status: 'dirty' },
      canUndo: true,
      canRedo: false,
    };
    this.emit();
    return result;
  }

  async captureReference(request: CadReferenceCaptureRequest): Promise<CadStableReferenceId> {
    this.assertAlive();
    this.requirePart();
    const ownership = this.documentRequest();
    const input = structuredClone(request);

    if (this.state.recompute.status !== 'clean' && this.state.recompute.status !== 'warning') {
      const rebuild = await this.recompute();
      this.assertCurrent(ownership);
      if (!rebuild.ok) {
        throw new Error(rebuild.error?.message ?? 'Cannot capture reference from an invalid model');
      }
    }

    this.assertCurrent(ownership);
    const captured = await this.runtime.captureReference(this.document, input, ownership);
    this.assertCurrent(ownership);
    const part = this.requirePart();
    const before = cloneDocument(this.document);
    const id = createCadId<CadStableReferenceId>('ref');
    const reference: CadStableReference = {
      id,
      ownerFeatureId: captured.ownerFeatureId,
      semanticRole: captured.semanticRole,
      locator: structuredClone(captured.locator),
    };
    part.stableReferences.push(reference);
    const redoBefore = this.redoStack;
    const dirtyBefore = this.state.dirty;
    this.documentGeneration++;
    this.undoStack.push(before);
    this.redoStack = [];
    this.lastRollback = {
      undoLength: this.undoStack.length,
      redoStack: redoBefore,
      dirty: dirtyBefore,
      generation: this.documentGeneration,
      capture: true,
    };
    this.state = {
      ...this.state,
      dirty: true,
      canUndo: true,
      canRedo: false,
    };
    this.emit();
    return id;
  }

  undo(): Promise<CadCommandResult> {
    return this.restoreHistory(this.undoStack, this.redoStack);
  }

  redo(): Promise<CadCommandResult> {
    return this.restoreHistory(this.redoStack, this.undoStack);
  }

  async discardLastChange(): Promise<CadCommandResult> {
    this.assertAlive();
    const rollback = this.lastRollback;
    if (!rollback || !this.undoStack.length || this.undoStack.length !== rollback.undoLength
      || this.documentGeneration !== rollback.generation) {
      return {
        ok: false,
        changed: false,
        error: { code: 'CAD_NO_LAST_CHANGE', message: 'Нет последнего изменения для отката' },
      };
    }
    const capture = rollback.captureRollback;
    const frameCount = capture ? 2 : 1;
    const previous = this.undoStack[this.undoStack.length - frameCount];
    this.lastRollback = null;
    if (capture) this.undoStack.splice(-2, 2);
    else this.undoStack.pop();
    this.document = previous;
    this.redoStack = capture ? capture.redoStack : rollback.redoStack;
    this.documentGeneration++;
    this.state = {
      ...this.state,
      documentKind: this.document.kind,
      dirty: capture ? capture.dirty : rollback.dirty,
      mode: 'rebuilding',
      canUndo: this.undoStack.length > 0,
      canRedo: this.redoStack.length > 0,
      recompute: { status: 'dirty' },
    };
    this.emit();
    const rebuild = await this.recompute();
    return rebuild.ok ? { ...rebuild, changed: true } : rebuild;
  }

  private async restoreHistory(from: CadDocument[], to: CadDocument[]): Promise<CadCommandResult> {
    this.assertAlive();
    if (!from.length) return { ok: true, changed: false };

    // Only the outgoing document can have external readers. The popped frame is private.
    this.lastRollback = null;
    to.push(cloneDocument(this.document));
    this.documentGeneration++;
    this.document = from.pop()!;
    this.state = {
      ...this.state,
      documentKind: this.document.kind,
      dirty: true,
      canUndo: this.undoStack.length > 0,
      canRedo: this.redoStack.length > 0,
      recompute: { status: 'dirty' },
    };
    this.emit();
    const rebuild = await this.recompute();
    return rebuild.ok ? { ...rebuild, changed: true } : rebuild;
  }

  async replaceDocument(document: CadDocument): Promise<void> {
    this.assertAlive();
    this.lastRollback = null;
    this.documentGeneration++;
    this.document = cloneDocument(document);
    this.undoStack = [];
    this.redoStack = [];
    this.state = {
      documentKind: document.kind,
      mode: 'idle',
      selection: [],
      canUndo: false,
      canRedo: false,
      dirty: false,
      recompute: { status: 'dirty' },
    };
    this.emit();
    await this.recompute();
  }

  subscribe(listener: CadApplicationListener): () => void {
    this.assertAlive();
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.documentGeneration++;
    this.lastRollback = null;
    this.listeners.clear();
    this.undoStack = [];
    this.redoStack = [];
    this.runtime.dispose();
  }

  private applyDocumentCommand(command: Exclude<CadCommand, { id: 'document.rebuild' }>): CadCommandResult {
    if (isEdit(command)) {
      // Validate before publishing. Failed commands must leave live references held by the editor intact.
      const candidate = cloneDocument(this.document);
      const result=(this.document.kind==='drawing'||this.document.kind==='fragment')&&
        (candidate.kind==='drawing'||candidate.kind==='fragment')&&
        (command.id==='draft.batch'||command.id==='draft.update'||command.id==='draft.create'||command.id==='draft.delete'||command.id==='draft.layers')
        ?drawingChange(this.document,candidate,command,this.drawingSolver)
        :applyDocumentEdit(candidate,command);
      // A fragment owns the optional feature data at its root. Rewinding
      // before the first feature removes keys that Object.assign would retain.
      if(this.document.kind==='fragment'&&candidate.kind==='fragment'){
        for(const key of ['equations','patterns','repeats','features'] as const)if(!(key in candidate))delete this.document[key];
      }
      Object.assign(this.document, candidate);
      return result;
    }
    const part = this.requirePart();

    if (isSketchGrowthCommand(command)) {
      return applySketchGrowthCommand(part, command);
    }

    return applyFeature(part, command);
  }

  private async recompute(): Promise<CadCommandResult> {
    const document = this.document;
    const current = this.documentRequest();
    const requestId = ++this.rebuildRequest;
    const ownership = { isCurrent: () => current.isCurrent() && requestId === this.rebuildRequest };
    this.state = { ...this.state, mode: 'rebuilding', recompute: { status: 'running' } };
    this.emit();
    try {
      this.assertCurrent(ownership);
      const result = await this.runtime.recompute(document, ownership);
      if (!ownership.isCurrent()) return supersededResult();
      const outcome = recomputeOutcome(result);
      this.state = { ...this.state, ...outcome.state };
      this.emit();
      return outcome.command;
    } catch (error) {
      if (!ownership.isCurrent()) return supersededResult();
      const outcome = recomputeFailure(error);
      this.state = { ...this.state, ...outcome.state };
      this.emit();
      return outcome.command;
    }
  }

  private documentRequest(): CadRuntimeRequest {
    const generation = this.documentGeneration;
    const documentId = this.document.documentId;
    return {
      isCurrent: () => !this.disposed && generation === this.documentGeneration
        && documentId === this.document.documentId,
    };
  }

  private assertCurrent(request: CadRuntimeRequest): void {
    if (!request.isCurrent()) throw new Error(supersededResult().error!.message);
  }

  private requirePart(): CadPartDocument {
    if (this.document.kind !== 'part') throw new Error('Command requires a Part document');
    return this.document;
  }

  private emit(): void {
    // A failed view must not interrupt recomputation or the other views.
    for (const listener of this.listeners) {
      try {
        listener(this.state);
      } catch (error) {
        console.error('CadApplication listener failed', error);
      }
    }
  }

  private assertAlive(): void {
    if (this.disposed) throw new Error('CadApplication is disposed');
  }
}
