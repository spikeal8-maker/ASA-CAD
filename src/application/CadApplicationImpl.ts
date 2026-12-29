import { captureStableReference, referencedFeature } from './ReferencedFeature';
import type { CadApplication, CadApplicationCheckpoint, CadApplicationListener, CadApplicationState } from '../contracts/application';
import type { CadCommand, CadCommandAvailability, CadCommandId, CadCommandResult } from '../contracts/commands';
import type { CadDocument, CadPartDocument } from '../contracts/document';
import type { CadStableReferenceId } from '../contracts/ids';
import type { CadReferenceCaptureRequest, CadRuntimeAdapter, CadRuntimeRequest } from '../contracts/runtime';
import { errorResult, recomputeOutcome, recomputeFailure, supersededResult } from './CadCommandOutcome';
import {
  getSketchGrowthCommandAvailability, isSketchGrowthCommandId,
} from './commands/SketchCommandHandlers';

import type {CadSketchSolverAdapter} from '../contracts/sketchSolver';
import { editAvailability, isEditId, isEdit } from './commands/DocumentEdits';
import { featureAvailability, featureExecutionAvailability } from './commands/PartFeatures';
import { needsAssociations, refreshDependencies } from './SketchDependencies';
import { prepareCommand } from './PreparedCommand';
import { applyCheckpoint, captureCheckpoint, planRollbackDiscard, pushRollbackFrame, runtimeVolume, type CadCheckpointHost, type CadLastRollback } from './CadHistoryFrames';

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
  private requestEpoch = 0;
  private rebuildRequest = 0;
  private lastRollback: CadLastRollback | null = null;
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

    const active = this.document;
    const before = cloneDocument(active);
    const draft=active.kind==='part'&&needsAssociations(active,command)?cloneDocument(active):undefined;
    const request=this.documentRequest();
    let result: CadCommandResult;
    try {
      const prepared=prepareCommand(draft??active,command,this.drawingSolver,this.runtime);
      if(prepared.solver){
        const owner=this.documentRequest();
        try{await prepared.solver.init();}catch(error){return errorResult(error);}
        if(!owner.isCurrent()||active!==this.document)return supersededResult();
      }
      result = prepared.apply();
      if(draft&&before.kind==='part'&&result.ok&&result.changed){
        await refreshDependencies(draft,before,command,this.runtime,request,this.drawingSolver);
        if(!request.isCurrent()||active!==this.document)return supersededResult();
        for(const key of Object.keys(active))if(!Object.hasOwn(draft,key))Reflect.deleteProperty(active,key);
        Object.assign(active,draft);
      }
    } catch (error) {
      if(draft&&!request.isCurrent())return supersededResult();
      if (!draft&&!isEdit(command)) this.document = before;
      return errorResult(error);
    }
    if (!result.changed) return result;

    pushRollbackFrame(this as unknown as CadCheckpointHost, before);
    this.emit();
    return result;
  }

  async executeReferenced(requests: CadReferenceCaptureRequest[], build: (refs: CadStableReferenceId[])=>CadCommand) {
    this.assertAlive();
    if (!requests.length) return this.execute(build([]));
    const result = await referencedFeature(this as unknown as CadCheckpointHost, this.runtime,
      this.documentRequest(), requests, build, () => this.recompute());
    if (result.ok && result.changed) this.emit();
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
    const part = this.requirePart();
    const reference = await captureStableReference(this.runtime,part,input,ownership);
    this.assertCurrent(ownership);
    const before = cloneDocument(this.document);
    part.stableReferences.push(reference);
    pushRollbackFrame(this as unknown as CadCheckpointHost, before, true);
    this.emit();
    return reference.id;
  }

  undo(): Promise<CadCommandResult> {
    return this.restoreHistory(this.undoStack, this.redoStack);
  }

  redo(): Promise<CadCommandResult> {
    return this.restoreHistory(this.redoStack, this.undoStack);
  }

  async discardLastChange(): Promise<CadCommandResult> {
    this.assertAlive();
    const plan = planRollbackDiscard(this.lastRollback, this.undoStack.length, this.documentGeneration);
    if (!plan) {
      return {
        ok: false,
        changed: false,
        error: { code: 'CAD_NO_LAST_CHANGE', message: 'Нет последнего изменения для отката' },
      };
    }
    const previous = this.undoStack[plan.previousIndex];
    this.lastRollback = null;
    if (plan.removeCount === 2) this.undoStack.splice(-2, 2);
    else this.undoStack.pop();
    this.document = previous;
    this.redoStack = plan.redoStack;
    this.documentGeneration++;
    this.state = {
      ...this.state,
      documentKind: this.document.kind,
      dirty: plan.dirty,
      mode: 'rebuilding',
      canUndo: this.undoStack.length > 0,
      canRedo: this.redoStack.length > 0,
      recompute: { status: 'dirty' },
    };
    this.emit();
    const rebuild = await this.recompute();
    return rebuild.ok ? { ...rebuild, changed: true } : rebuild;
  }

  createCheckpoint(): CadApplicationCheckpoint {
    this.assertAlive();
    return captureCheckpoint(this as unknown as CadCheckpointHost);
  }

  async restoreCheckpoint(checkpoint: CadApplicationCheckpoint): Promise<boolean> {
    this.assertAlive();
    applyCheckpoint(this as unknown as CadCheckpointHost, checkpoint);
    this.emit();
    return (await this.recompute()).ok;
  }

  getModelVolume(): number | null {
    return runtimeVolume(this.runtime);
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

  /** Transfer immutable undo frames when retiring a local tab. Never retain its runtime. */
  tabHistory() {
    return { undo: this.undoStack.slice(-40), redo: this.redoStack.slice(-40) };
  }

  async replaceDocument(document: CadDocument, history?: ReturnType<CadApplicationImpl['tabHistory']>): Promise<void> {
    this.assertAlive();
    this.lastRollback = null;
    this.documentGeneration++;
    this.document = cloneDocument(document);
    this.undoStack = history?.undo ?? [];
    this.redoStack = history?.redo ?? [];
    this.state = {
      documentKind: document.kind,
      mode: 'idle',
      selection: [],
      canUndo: this.undoStack.length > 0,
      canRedo: this.redoStack.length > 0,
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
    const epoch = this.requestEpoch;
    const documentId = this.document.documentId;
    return {
      isCurrent: () => !this.disposed && epoch === this.requestEpoch && generation === this.documentGeneration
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
