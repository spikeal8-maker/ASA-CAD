import type { CadDocument, CadPartDocument } from '../contracts/document';
import type {
  CadRenderFaceGroup,
  CadRenderModel,
  CadRenderModelProvider,
} from '../contracts/render';
import { OccConverter } from '../../vendor/toubkal/src/services/OccConverter';
import type { OpenCascadePartRuntime } from './OpenCascadePartRuntime';

interface OpenCascadeRuntimeInternals {
  oc: any;
  finalShape: any | null;
}

interface RenderCacheEntry {
  runtimeRevision: number;
  deflection: number;
  relTol: number | undefined;
  model: CadRenderModel;
}

/**
 * Render-time chord quality of the DISPLAY triangulation only. The size-relative
 * 0.008 floor visibly faceted Ø90-class cylinders (~15 segments); 0.002 keeps the
 * silhouette smooth while B-Rep geometry, exact bounds and volumes stay untouched
 * (bounds come from BRepBndLib.AddOptimal with triangulation disabled). Deliberately
 * NOT tier-gated: the owner visual contract judges the acceptance surface (software
 * GL included), and product parts are small enough that the finer mesh stays cheap.
 */
const RENDER_RELATIVE_CHORD_TOLERANCE = 0.002;

/**
 * M2 presentation adapter. Native OpenCascade and Three.js objects stay inside
 * this runtime layer; callers receive only ASA IDs plus structured-cloneable
 * typed arrays.
 *
 * OpenCascadePartRuntime intentionally kept its M1 public contract minimal. The
 * adapter therefore reads the two runtime-owned fields it needs in one isolated
 * place instead of exposing native shapes through the public product API.
 */
export class OpenCascadePartRenderAdapter implements CadRenderModelProvider {
  private cache: RenderCacheEntry | null = null;

  constructor(private readonly runtime: OpenCascadePartRuntime) {}

  getRenderModel(
    document: Readonly<CadDocument>,
    options: { deflection?: number } = {},
  ): CadRenderModel | null {
    if (document.kind !== 'part') return null;

    const analysis = this.runtime.getLastAnalysis();
    if (!analysis) return null;

    const deflection = options.deflection ?? 0.1;
    const relTol = RENDER_RELATIVE_CHORD_TOLERANCE;
    if (
      this.cache?.runtimeRevision === analysis.runtimeRevision &&
      this.cache.deflection === deflection &&
      this.cache.relTol === relTol
    ) {
      return this.cache.model;
    }

    const internals = this.runtime as unknown as OpenCascadeRuntimeInternals;
    if (!internals.oc || !internals.finalShape) return null;

    const geometry = OccConverter.shapeToThreeGeometry(
      internals.oc,
      internals.finalShape,
      deflection,
      relTol,
    );

    try {
      const position = geometry.getAttribute('position');
      const normal = geometry.getAttribute('normal');
      const index = geometry.getIndex();
      if (!position || !normal || !index) return null;

      const part = document as Readonly<CadPartDocument>;
      const sourceFeature = [...part.features].reverse().find((feature) => !feature.suppressed);
      const body = part.bodies.find((item) => item.visible) ?? part.bodies[0];
      const rawGroups = Array.isArray(geometry.userData.faceGroups)
        ? geometry.userData.faceGroups as Array<{ start: number; count: number; face: number }>
        : [];
      const faceGroups: CadRenderFaceGroup[] = rawGroups.map((group) => ({
        start: group.start,
        count: group.count,
        faceIndex: group.face,
      }));

      const model: CadRenderModel = {
        runtimeRevision: `occ-${analysis.runtimeRevision}`,
        bounds: { ...analysis.bounds },
        meshes: [{
          meshId: String(body?.id ?? sourceFeature?.id ?? document.documentId),
          bodyId: body?.id,
          sourceFeatureId: sourceFeature?.id,
          positions: Float32Array.from(position.array as ArrayLike<number>),
          normals: Float32Array.from(normal.array as ArrayLike<number>),
          indices: Uint32Array.from(index.array as ArrayLike<number>),
          faceGroups,
        }],
      };

      this.cache = { runtimeRevision: analysis.runtimeRevision, deflection, relTol, model };
      return model;
    } finally {
      geometry.dispose();
    }
  }
}
