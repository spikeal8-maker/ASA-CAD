import { reportCadFailure } from './LabDiagnostics';
import { IdlePartKernel } from './IdlePartKernel';
import type { CadDocument } from '../contracts/document';
import type { CadSketchId } from '../contracts/ids';
import type {
  CadReferenceCaptureRequest,
  CadRuntimeAdapter,
  CadRuntimeRecomputeResult,
  CadRuntimeReferenceCaptureResult,
  CadRuntimeRequest,
} from '../contracts/runtime';
import type { CadRenderModel, CadRenderModelProvider } from '../contracts/render';
import type { StepExchange, StepSource } from '../contracts/importedBody';
import type {SheetData,SheetExchange} from '../contracts/construction/parametric';
import type { CadMeasurementAdapter, CadMeasurementRequest, CadMeasurementResult } from '../contracts/measurement';
import type { CadSketchSolverAdapter } from '../contracts/sketchSolver';
import { SolvedSketchPartRuntimeAdapter } from '../runtime/SolvedSketchPartRuntimeAdapter';
import { OpenCascadeMeasurementAdapter } from '../runtime/OpenCascadeMeasurementAdapter';
import type { OpenCascadeShapeView } from '../runtime/OpenCascadeMeasure';
import type { OpenCascadePartAnalysis } from '../runtime/OpenCascadePartRuntime';
import { solveMeasuredSketch } from '../application/SketchMeasurements';
import { LazyCadRuntimeLoader, type CadRuntimeLoadState } from './LazyCadRuntimeLoader';
import { probeCurrentBrowserCapabilities } from './capabilities';

interface LoadedPartRuntime {
  runtime: CadRuntimeAdapter;
  /** Dedicated solved adapter for read-only measurement; never shares app request ids. */
  measurementRuntime?: CadRuntimeAdapter;
  render: CadRenderModelProvider & Partial<StepExchange&SheetExchange>;
  releaseKernel?: () => void;
}
interface AcceptedRender {
  source: Readonly<CadDocument>;
  snapshot: Readonly<CadDocument>;
  ownership: CadRuntimeRequest;
  model: CadRenderModel | null;
  deflection: number;
  analysis: OpenCascadePartAnalysis | null;
}
interface MeasurementOutcome {
  result: CadRuntimeRecomputeResult;
  analysis: OpenCascadePartAnalysis | null;
  shape?: OpenCascadeShapeView | null;
}

/** Lazy product bridge. Only the current request can publish runtime/render state. */
export class BrowserPartRuntimeAdapter implements CadRuntimeAdapter, CadRenderModelProvider, CadMeasurementAdapter {
  private requestId = 0;
  private lastRenderedRequest = 0;
  private disposed = false;
  private accepted: AcceptedRender | null = null;
  private appOperations = 0;
  private readonly appIdleWaiters = new Set<() => void>();
  private activeMeasurementToken: symbol | null = null;
  private measurementSolverPromise: Promise<CadSketchSolverAdapter> | null = null;
  private readonly loader: LazyCadRuntimeLoader<LoadedPartRuntime>;

  constructor(
    loader?: LazyCadRuntimeLoader<LoadedPartRuntime>,
    localProjectId?: string,
    private readonly measurementSolver?: CadSketchSolverAdapter,
  ) {
    this.loader = loader ?? createPartRuntimeLoader(() => !this.disposed, localProjectId);
  }

  async measure(
    document: Readonly<CadDocument>,
    request: CadMeasurementRequest,
  ): Promise<CadMeasurementResult> {
    if (this.disposed) throw new Error('BrowserPartRuntimeAdapter disposed');
    if (request.kind === 'sketch-entities') {
      const adapter = new OpenCascadeMeasurementAdapter(null, {
        solveSketch: (source, sketchId) => this.solveSketchForMeasurement(source, sketchId),
      });
      return adapter.measure(document, request);
    }
    let captured: OpenCascadePartAnalysis | null = null;
    let capturedShape: OpenCascadeShapeView | null = null;
    const requireShape = request.kind !== 'model-summary'||!!request.inspect;
    const adapter = new OpenCascadeMeasurementAdapter({
      recompute: async (source) => {
        const outcome = await this.measureModel(source, requireShape);
        captured = outcome.analysis;
        capturedShape = outcome.shape ?? null;
        return outcome.result;
      },
      getLastAnalysis: () => captured,
      getLastShape: () => capturedShape,
    });
    return adapter.measure(document, request);
  }

  /** Share the existing lazy load with the first edit. A failed speculative
   * request must leave the normal command free to retry with diagnostics. */
  prepareForPlacement(): void {
    if (!this.disposed && this.getLoadState().status === 'idle') void this.load().catch(() => {});
  }

  getLoadState(): Readonly<CadRuntimeLoadState> {
    return this.loader.getState();
  }

  /** Accepted analysis for the last valid recompute/capture; used by compound feature guards. */
  getLastAnalysis(): OpenCascadePartAnalysis | null {
    return copyAnalysis(this.accepted?.analysis ?? null);
  }

  async projectSource(part:Readonly<import('../contracts/document').CadPartDocument>, owner:CadRuntimeRequest){
    const {runtime}=await this.load();
    this.assertCurrent(owner);
    if(!runtime.projectSource)throw Error('Не удалось получить модель для проекции');
    const model=await runtime.projectSource(part,owner);
    this.assertCurrent(owner);
    return model;
  }

  async verifyHistoryMove(...args:Parameters<NonNullable<CadRuntimeAdapter['verifyHistoryMove']>>){
    const {runtime}=await this.load();
    this.assertCurrent(args[2]);
    if(!runtime.verifyHistoryMove)throw Error('Для перестановки группы требуется проверка геометрии');
    await runtime.verifyHistoryMove(...args);
    this.assertCurrent(args[2]);
  }

  async recompute(document: Readonly<CadDocument>, parent?: CadRuntimeRequest): Promise<CadRuntimeRecomputeResult> {
    const ownership = this.beginRequest(parent);
    this.beginAppOperation();
    try {
      this.assertCurrent(ownership);
      if (document.kind !== 'part' || document.features.every(feature => feature.suppressed)) {
        this.accepted = null;
        return {
          ok: true, diagnostics: [],
          runtimeRevision: document.kind === 'part' ? 'part-no-brep' : document.kind + '-no-runtime',
        };
      }
      const snapshot = structuredClone(document);
      const loaded = await this.load();
      this.assertCurrent(ownership);
      const result = await loaded.runtime.recompute(snapshot, ownership);
      this.assertCurrent(ownership);
      if (result.ok) {
        const analysis = copyAnalysis(readRuntimeAnalysis(loaded.runtime));
        this.accepted = this.acceptRender(document, snapshot, ownership, loaded, analysis);
      } else {
        this.accepted = null;
        reportCadFailure('geometry');
      }
      return result;
    } catch (error) {
      if (ownership.isCurrent()) {
        this.accepted = null;
        reportCadFailure('runtime');
      }
      throw error;
    } finally {
      this.endAppOperation();
    }
  }

  async captureReference(
    document: Readonly<CadDocument>,
    request: CadReferenceCaptureRequest,
    parent?: CadRuntimeRequest,
  ): Promise<CadRuntimeReferenceCaptureResult> {
    const ownership = this.beginRequest(parent);
    this.beginAppOperation();
    try {
      this.assertCurrent(ownership);
      const snapshot = structuredClone(document);
      const input = structuredClone(request);
      const loaded = await this.load();
      this.assertCurrent(ownership);
      const captured = await loaded.runtime.captureReference(snapshot, input, ownership);
      this.assertCurrent(ownership);
      const analysis = copyAnalysis(readRuntimeAnalysis(loaded.runtime));
      this.accepted = this.acceptRender(document, snapshot, ownership, loaded, analysis);
      return captured;
    } catch (error) {
      if (ownership.isCurrent()) reportCadFailure('runtime');
      throw error;
    } finally {
      this.endAppOperation();
    }
  }

  getRenderModel(document: Readonly<CadDocument>, options: { deflection?: number } = {}): CadRenderModel | null {
    const accepted = this.accepted;
    if (this.disposed || !accepted) return null;
    // A rejected synchronous command may restore an equivalent document clone.
    if (document !== accepted.source && JSON.stringify(document) !== JSON.stringify(accepted.source)) return null;
    const deflection = options.deflection ?? 0.1;
    if (accepted.deflection === deflection) return accepted.model;
    if (!accepted.ownership.isCurrent()) return null;
    const loaded = this.loader.getIfReady();
    if (!loaded) return null;
    accepted.model = loaded.render.getRenderModel(accepted.snapshot, options);
    accepted.deflection = deflection;
    return accepted.model;
  }

  async inspectStep(source:StepSource){
    const {render}=await this.load();
    if(!render.inspectStep)throw Error('Импорт STEP недоступен');
    return render.inspectStep(source);
  }

  validateShell(items:SheetData[],make=false){
    const k=this.loader.getIfReady()?.runtime;
    if(!k?.validateShell)throw Error('Дождитесь загрузки ядра');
    return k.validateShell(items,make);
  }
  surfaceShell(items:SheetData[],solid:boolean){
    const render=this.loader.getIfReady()?.render;
    if(!render?.surfaceShell)throw Error('Для сшивки дождитесь загрузки ядра');
    return render.surfaceShell(items,solid);
  }
  surfaceStep(tool:string,values:string[],second?:SheetData){
    const render=this.loader.getIfReady()?.render;
    if(!render?.surfaceStep)throw Error('Для STEP дождитесь загрузки ядра');
    return render.surfaceStep(tool,values,second);
  }

  exportStep(document:Readonly<CadDocument>,ids:string[]){
    const loaded=this.loader.getIfReady();
    const model=this.getRenderModel(document);
    if(!this.accepted?.ownership.isCurrent()||!model||!loaded?.render.exportStep||
      ids.some(id=>!model.meshes.some(m=>m.meshId===id)))throw Error('Перестройте деталь перед экспортом STEP');
    return loaded.render.exportStep(this.accepted.snapshot,ids);
  }

  dispose(): void {
    if (this.disposed) return;
    const reusable = !!this.accepted && this.lastRenderedRequest === this.requestId;
    this.disposed = true;
    this.requestId++;
    this.activeMeasurementToken = null;
    this.measurementSolverPromise = null;
    this.accepted = null;
    this.wakeAppIdleWaiters();
    const loaded = this.loader.getIfReady();
    loaded?.runtime.dispose();
    if (reusable) loaded?.releaseKernel?.();
    if (this.loader.getState().status !== 'loading') this.loader.reset();
  }

  private async measureModel(
    document: Readonly<CadDocument>,
    requireShape = false,
  ): Promise<MeasurementOutcome> {
    if (this.disposed) throw new Error('BrowserPartRuntimeAdapter disposed');
    if (document.kind !== 'part' || document.features.every(feature => feature.suppressed)) {
      return {
        result: {
          ok: true, diagnostics: [],
          runtimeRevision: document.kind === 'part' ? 'part-no-brep' : document.kind + '-no-runtime',
        },
        analysis: null,
        shape: null,
      };
    }
    if (!requireShape) {
      const cached = this.cachedModelAnalysis(document);
      if (cached) return cachedMeasurement(cached);
    }
    const startRequest = this.requestId;
    const token = Symbol('part-measurement');
    const ownership: CadRuntimeRequest = {
      isCurrent: () => !this.disposed && this.activeMeasurementToken === token
        && this.requestId === startRequest,
    };
    this.activeMeasurementToken = token;
    try {
      const snapshot = structuredClone(document);
      const loaded = await this.load();
      if (!ownership.isCurrent()) return supersededMeasurement();
      // Always let an in-flight application operation settle first; application
      // requests never wait for measurement and a newer app request aborts it.
      const ready = await this.waitForAppIdle(startRequest);
      if (!ready || !ownership.isCurrent()) return supersededMeasurement();
      if (!requireShape) {
        const accepted = this.cachedModelAnalysis(document);
        if (accepted) return cachedMeasurement(accepted);
      }
      this.markAcceptedStaleIfDifferent(snapshot);
      const measurementRuntime = loaded.measurementRuntime ?? loaded.runtime;
      const result = await measurementRuntime.recompute(snapshot, ownership);
      if (!ownership.isCurrent()) return supersededMeasurement();
      if (!result.ok) reportCadFailure('geometry');
      const analysis = result.ok ? copyAnalysis(readRuntimeAnalysis(measurementRuntime)) : null;
      const shape = result.ok && requireShape ? readRuntimeShape(measurementRuntime) : null;
      return { result, analysis, shape };
    } catch (error) {
      if (ownership.isCurrent()) reportCadFailure('runtime');
      throw error;
    } finally {
      if (this.activeMeasurementToken === token) this.activeMeasurementToken = null;
    }
  }

  private cachedModelAnalysis(document: Readonly<CadDocument>): OpenCascadePartAnalysis | null {
    const accepted = this.accepted;
    if (!accepted?.analysis) return null;
    if (JSON.stringify(document) !== JSON.stringify(accepted.snapshot)) return null;
    return copyAnalysis(accepted.analysis);
  }

  private markAcceptedStaleIfDifferent(snapshot: Readonly<CadDocument>): void {
    const accepted = this.accepted;
    if (!accepted) return;
    if (JSON.stringify(snapshot) === JSON.stringify(accepted.snapshot)) return;
    // The shared core cache now holds the measured snapshot; keep the last
    // materialized render for its default deflection but forbid re-tessellation
    // from the mismatching cache until the next owning rebuild accepts it.
    this.accepted = { ...accepted, ownership: { isCurrent: () => false } };
  }

  private async solveSketchForMeasurement(
    document: Readonly<CadDocument>,
    sketchId: CadSketchId,
  ): Promise<Readonly<CadDocument>> {
    if (this.disposed) throw new Error('BrowserPartRuntimeAdapter disposed');
    const solver = await this.getMeasurementSolver();
    if (this.disposed) throw new Error('BrowserPartRuntimeAdapter disposed');
    return solveMeasuredSketch(document, sketchId, solver);
  }

  private getMeasurementSolver(): Promise<CadSketchSolverAdapter> {
    if (this.measurementSolver) return Promise.resolve(this.measurementSolver);
    if (!this.measurementSolverPromise) {
      this.measurementSolverPromise = import('./SharedBrowserSketchSolver')
        .then(module => module.createSharedBrowserSketchSolverClient())
        .catch(error => {
          this.measurementSolverPromise = null;
          throw error;
        });
    }
    return this.measurementSolverPromise;
  }

  private beginAppOperation(): void {
    this.appOperations += 1;
  }

  private endAppOperation(): void {
    this.appOperations = Math.max(0, this.appOperations - 1);
    if (this.appOperations === 0) this.wakeAppIdleWaiters();
  }

  private wakeAppIdleWaiters(): void {
    const waiters = [...this.appIdleWaiters];
    this.appIdleWaiters.clear();
    for (const wake of waiters) wake();
  }

  private waitForAppIdle(startRequest: number): Promise<boolean> {
    if (this.disposed || this.requestId !== startRequest) return Promise.resolve(false);
    if (this.appOperations === 0) return Promise.resolve(true);
    return new Promise(resolve => {
      const check = () => {
        if (this.disposed || this.requestId !== startRequest) resolve(false);
        else if (this.appOperations === 0) resolve(true);
        else this.appIdleWaiters.add(check);
      };
      this.appIdleWaiters.add(check);
    });
  }

  private beginRequest(parent?: CadRuntimeRequest): CadRuntimeRequest {
    const id = ++this.requestId;
    this.wakeAppIdleWaiters();
    return { isCurrent: () => !this.disposed && id === this.requestId && (parent?.isCurrent() ?? true) };
  }

  private assertCurrent(request: CadRuntimeRequest): void {
    if (!request.isCurrent()) throw new Error('CAD runtime request superseded or disposed');
  }

  private async load(): Promise<LoadedPartRuntime> {
    try {
      const loaded = await this.loader.load();
      if (this.disposed) {
        // Concurrent waiters share one instance; reset makes this cleanup run once.
        if (this.loader.getIfReady() === loaded) {
          loaded.runtime.dispose();
          this.loader.reset();
        }
        throw new Error('BrowserPartRuntimeAdapter disposed while loading');
      }
      return loaded;
    } catch (error) {
      if (this.disposed && this.loader.getState().status !== 'loading') this.loader.reset();
      throw error;
    }
  }

  private acceptRender(
    source: Readonly<CadDocument>, snapshot: Readonly<CadDocument>,
    ownership: CadRuntimeRequest, loaded: LoadedPartRuntime,
    analysis: OpenCascadePartAnalysis | null,
  ): AcceptedRender {
    this.assertCurrent(ownership);
    // Snapshot the last valid model before another request can mutate the OCC cache.
    // Pending rebuilds keep this model for the same document, preserving the camera.
    const model = loaded.render.getRenderModel(snapshot);
    this.lastRenderedRequest = this.requestId;
    return { source, snapshot, ownership, model, deflection: 0.1, analysis };
  }
}

function cachedMeasurement(analysis: OpenCascadePartAnalysis): MeasurementOutcome {
  return {
    result: { ok: true, diagnostics: [], runtimeRevision: `occ-${analysis.runtimeRevision}` },
    analysis,
  };
}

function supersededMeasurement(): MeasurementOutcome {
  return {
    result: {
      ok: false,
      diagnostics: [{
        severity: 'error',
        code: 'CAD_RUNTIME_SUPERSEDED',
        message: 'CAD runtime request superseded',
      }],
    },
    analysis: null,
  };
}

function readRuntimeAnalysis(runtime: CadRuntimeAdapter): Readonly<OpenCascadePartAnalysis> | null {
  const reader = runtime as CadRuntimeAdapter & {
    getLastAnalysis?: () => Readonly<OpenCascadePartAnalysis> | null;
  };
  return typeof reader.getLastAnalysis === 'function' ? reader.getLastAnalysis() : null;
}

function readRuntimeShape(runtime: CadRuntimeAdapter): OpenCascadeShapeView | null {
  const reader = runtime as CadRuntimeAdapter & {
    getMeasurementShape?: () => OpenCascadeShapeView | null;
  };
  if (typeof reader.getMeasurementShape === 'function') {
    const shape = reader.getMeasurementShape();
    if (shape) return shape;
  }
  const structural = runtime as unknown as { oc?: any; finalShape?: any | null };
  return structural.oc && structural.finalShape
    ? { oc: structural.oc, shape: structural.finalShape }
    : null;
}

function copyAnalysis(analysis: Readonly<OpenCascadePartAnalysis> | null): OpenCascadePartAnalysis | null {
  if (!analysis) return null;
  const { bounds, volume, featureCount, runtimeRevision } = analysis;
  const values = [
    bounds.minX, bounds.minY, bounds.minZ, bounds.maxX, bounds.maxY, bounds.maxZ, volume, featureCount,
  ];
  if (!values.every(Number.isFinite)) return null;
  return {
    bounds: { ...bounds },
    volume,
    ...(analysis.centerOfMass && { centerOfMass: [...analysis.centerOfMass] as const }),
    featureCount,
    runtimeRevision,
  };
}

const idle = new IdlePartKernel<{ HEAPU8?: Uint8Array }>();

function createPartRuntimeLoader(isAlive: () => boolean, localProjectId?: string): LazyCadRuntimeLoader<LoadedPartRuntime> {
  return new LazyCadRuntimeLoader(probeCurrentBrowserCapabilities, async () => {
    const [openCascadeModule, runtimeModule, renderModule, solverModule] = await Promise.all([
      import('opencascade.js'),
      import('../runtime/OpenCascadePartRuntime'),
      import('../runtime/OpenCascadePartRenderAdapter'),
      import('./SharedBrowserSketchSolver'),
    ]);
    if (!isAlive()) throw new Error('BrowserPartRuntimeAdapter disposed while loading');
    const kernel = await idle.take(localProjectId, () => openCascadeModule.default());
    const oc = kernel.value;
    if (!isAlive()) throw new Error('BrowserPartRuntimeAdapter disposed while loading');
    const coreRuntime = new runtimeModule.OpenCascadePartRuntime(oc);
    const solverClient = solverModule.createSharedBrowserSketchSolverClient();
    const runtime = new SolvedSketchPartRuntimeAdapter(coreRuntime, solverClient);
    // Separate adapter/request-id space for read-only measurement; it shares the
    // same core kernel and solver cache but can never supersede app requests.
    const measurementRuntime = new SolvedSketchPartRuntimeAdapter(coreRuntime, solverClient);
    const render = new renderModule.OpenCascadePartRenderAdapter(coreRuntime);
    const heapBytes = () => oc.HEAPU8?.byteLength ?? Infinity;
    const initialBytes = heapBytes();
    return { runtime, measurementRuntime, render, releaseKernel: () => {
      // Only a small, unexpanded heap can stay warm between local editor mounts.
      if (initialBytes <= 100 * 1024 * 1024 && heapBytes() === initialBytes) kernel.release();
    } };
  });
}
