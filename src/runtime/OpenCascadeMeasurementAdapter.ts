import type {
  CadMeasurementAdapter,
  CadMeasurementRequest,
  CadMeasurementResult,
} from '../contracts/measurement';
import type { CadDocument } from '../contracts/document';
import type { CadSketchId } from '../contracts/ids';
import type { CadRuntimeRecomputeResult } from '../contracts/runtime';
import type { OpenCascadePartAnalysis } from './OpenCascadePartRuntime';
import { measureSketchEntities } from '../application/SketchMeasurements';
import {checkInterference,inspectSurface} from './SolidInspection';
import {
  CadSolidMeasurementError,
  measureSolidEdge,
  measureSolidFace,
  type OpenCascadeShapeView,
} from './OpenCascadeMeasure';

/** Structural runtime view used by the measurement adapter. */
export interface OpenCascadeMeasurementRuntime {
  recompute(document: Readonly<CadDocument>): Promise<CadRuntimeRecomputeResult>;
  getLastAnalysis(): Readonly<OpenCascadePartAnalysis> | null;
  /** Live B-Rep shape of the last successful recompute (runtime-internal only). */
  getLastShape?(): OpenCascadeShapeView | null;
}

export interface OpenCascadeMeasurementOptions {
  /** Resolve transient solved Sketch geometry through the shared solver seam. */
  solveSketch?: (
    document: Readonly<CadDocument>,
    sketchId: CadSketchId,
  ) => Promise<Readonly<CadDocument>>;
}

type MeasurementRuntimeSource =
  | OpenCascadeMeasurementRuntime
  | (() => Promise<OpenCascadeMeasurementRuntime>);

/**
 * Measurement adapter. Model summaries and solid edge/face measurements reuse
 * the same Part runtime/recompute path as modeling; sketch measurements derive
 * serializable ASA values from transiently solved document geometry. No native
 * kernel object crosses this seam.
 */
export class OpenCascadeMeasurementAdapter implements CadMeasurementAdapter {
  constructor(
    private readonly runtime: MeasurementRuntimeSource | null,
    private readonly options: OpenCascadeMeasurementOptions = {},
  ) {}

  async measure(
    document: Readonly<CadDocument>,
    request: CadMeasurementRequest,
  ): Promise<CadMeasurementResult> {
    if (request.kind === 'sketch-entities') {
      const resolved = this.options.solveSketch
        ? await this.options.solveSketch(document, request.sketchId)
        : document;
      return measureSketchEntities(resolved, request);
    }
    const solid = request.kind === 'solid-edge' || request.kind === 'solid-face';
    if (request.kind !== 'model-summary' && !solid) {
      throw new Error(`Unsupported measurement: ${(request as { kind: string }).kind}`);
    }
    if (!this.runtime) throw new Error('Measurement runtime is unavailable');
    const runtime = typeof this.runtime === 'function' ? await this.runtime() : this.runtime;
    const recompute = await runtime.recompute(document);
    if (!recompute.ok) {
      const message = recompute.diagnostics.find((item) => item.severity === 'error')?.message
        ?? 'Measurement recompute failed';
      if (solid) throw new CadSolidMeasurementError('MEASURE_RECOMPUTE_FAILED', message);
      throw new Error(message);
    }

    if (solid) {
      const shape = runtime.getLastShape?.() ?? null;
      return request.kind === 'solid-edge'
        ? measureSolidEdge(shape, request)
        : measureSolidFace(shape, request);
    }

    const analysis = runtime.getLastAnalysis();
    if (!analysis) throw new Error('Model has no measurable B-Rep result');
    const shape = request.inspect && runtime.getLastShape?.();
    if(request.inspect&&!shape)throw Error('Для анализа нужно перестроенное тело.');

    return {
      kind: 'model-summary',
      bounds: {
        min: [analysis.bounds.minX, analysis.bounds.minY, analysis.bounds.minZ],
        max: [analysis.bounds.maxX, analysis.bounds.maxY, analysis.bounds.maxZ],
      },
      volume: analysis.volume,
      ...(shape&&request.inspect==='interference'&&{collisions:checkInterference(shape)}),
      ...(shape&&request.inspect==='surface'&&{surface:inspectSurface(shape)}),
      ...(analysis.centerOfMass && { centerOfMass: analysis.centerOfMass }),
      featureCount: analysis.featureCount,
    };
  }
}
