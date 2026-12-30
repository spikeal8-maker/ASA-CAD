import {runtimePrism} from './RuntimePrisms';
import { evaluateFacePrism } from './OpenCascadeFacePrism';
import { evaluateDraftAngle } from './OpenCascadeDraftAngle';
import { nearestVertex } from './OpenCascadeVertex';
import { shapeBounds, shapeMass, type SolidMass } from './ShapeAnalysis';
import { ObjectSolids } from './ObjectSolids';
import {checkShell} from './OpenCascadeSheet';
import type { Item } from '../contracts/objects';
import type { CadDocument, CadFeature, CadPartDocument } from '../contracts/document';
import { evaluateEdgeBlend } from './OpenCascadeEdgeBlend';
import { evaluateRevolveFeature } from './OpenCascadeRevolve';
import { evaluateShellFeature } from './OpenCascadeShellFeature';
import type {
  CadReferenceCaptureRequest, CadRuntimeAdapter, CadRuntimeDiagnostic,
  CadRuntimeRecomputeResult, CadRuntimeReferenceCaptureResult,
} from '../contracts/runtime';
import { measureSolidEdge } from './OpenCascadeMeasure';
import { captureFaceAtPoint } from '../../vendor/toubkal/src/services/StableRef';

export interface OpenCascadePartAnalysis extends SolidMass {
  bounds: ReturnType<typeof shapeBounds>; featureCount: number; runtimeRevision: number;
}
export class OpenCascadePartRuntime implements CadRuntimeAdapter {
  readonly objects = new ObjectSolids();
  private featureShapes = new Map<string, any>();
  private finalShape: any | null = null;
  private runtimeRevision = 0;
  private lastAnalysis: OpenCascadePartAnalysis | null = null;
  private disposed = false;

  constructor(private readonly oc: any) {
    if (!oc) throw new Error('OpenCascade instance is required');
  }

  getLastAnalysis(): Readonly<OpenCascadePartAnalysis> | null { return this.lastAnalysis; }
  validateShell(items: import('../contracts/construction/parametric').SheetData[],make=false){this.assertAlive();return checkShell(this.oc,items,make);}

  async recompute(document: Readonly<CadDocument>): Promise<CadRuntimeRecomputeResult> {
    this.assertAlive();
    this.clearShapes();
    if (document.kind !== 'part') {
      return { ok: false, diagnostics: [{
        severity: 'error', code: 'M1_RUNTIME_PART_ONLY',
        message: `M1 OpenCascade runtime currently supports Part only, got ${document.kind}`,
      }] };
    }
    const diagnostics: CadRuntimeDiagnostic[] = [];
    try {
      if(!document.features.some(f=>f.type==='objects'&&!f.suppressed))this.objects.clear();
      let shape: any | null = null;
      for (const feature of document.features) {
        if (feature.suppressed) continue;
        shape = this.evaluateFeature(document, feature, shape);
        this.featureShapes.set(feature.id, shape);
      }
      this.finalShape = shape;
      this.runtimeRevision++;
      this.lastAnalysis = shape ? {
        bounds: shapeBounds(this.oc,shape), ...shapeMass(this.oc,shape,this.objects.adaptive),
        featureCount: document.features.filter(f=>!f.suppressed).length,
        runtimeRevision: this.runtimeRevision,
      } : null;
      return { ok: true, diagnostics, runtimeRevision: `occ-${this.runtimeRevision}` };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      diagnostics.push({ severity: 'error', code: 'M1_RECOMPUTE_FAILED', message });
      this.finalShape = null;
      this.lastAnalysis = null;
      return { ok: false, diagnostics };
    }
  }

  async captureReference(document: Readonly<CadDocument>,
    request: CadReferenceCaptureRequest): Promise<CadRuntimeReferenceCaptureResult> {
    this.assertAlive();
    if (document.kind !== 'part') throw new Error('M1 reference capture currently supports Part only');
    let shape = this.featureShapes.get(request.sourceFeatureId);
    if (!shape) {
      const rebuilt = await this.recompute(document);
      if (!rebuilt.ok) throw new Error(rebuilt.diagnostics[0]?.message ?? 'Cannot rebuild source feature');
      shape = this.featureShapes.get(request.sourceFeatureId);
    }
    if (!shape) throw new Error(`No runtime shape for feature ${request.sourceFeatureId}`);
    let locator: Record<string, unknown> | null = null;
    if (request.kind === 'face') {
      const signature = captureFaceAtPoint(this.oc, shape, [...request.point] as [number, number, number]);
      if (signature) locator = { ...signature };
    } else if (request.kind === 'edge') {
      locator = { ...measureSolidEdge({ oc: this.oc, shape }, { point: request.point }).signature };
    } else {
      const signature = nearestVertex(this.oc, shape, request.point);
      if (signature) locator = { ...signature };
    }
    if (!locator) throw new Error(`Could not capture ${request.kind} reference on feature ${request.sourceFeatureId}`);
    return { ownerFeatureId: request.sourceFeatureId, semanticRole: request.semanticRole, locator };
  }

  dispose(): void {
    if (this.disposed) return;
    this.clearShapes();
    this.objects.clear();
    this.disposed = true;
  }

  private evaluateFeature(part: CadPartDocument, feature: CadFeature, currentShape: any | null): any {
    const cut=feature.type==='cut-revolve';
    if(!currentShape&&(cut||feature.type==='cut-extrude'))throw Error(`${feature.name}: cut has no target body`);
    switch (feature.type) {
      case 'objects':return this.objects.build(this.oc, feature.parameters.objects as Item[],currentShape);
      case 'extrude':
      case 'cut-extrude':return runtimePrism(this.oc,part,feature,currentShape,this.featureShapes,this.objects.adaptive);
      case 'revolve':
      case 'cut-revolve':
        return evaluateRevolveFeature(this.oc,part,feature,currentShape,this.featureShapes,cut);
      case 'full-fillet':
      case 'fillet':
      case 'chamfer':
        if (!currentShape) throw new Error(`${feature.name}: ${feature.type} has no target body`);
        return evaluateEdgeBlend(this.oc, currentShape, feature, part, this.featureShapes);
      case 'edit-faces':
      case 'face-prism': return evaluateFacePrism(this.oc, part, feature, currentShape, this.featureShapes);
      case 'draft': return evaluateDraftAngle(this.oc, part, feature, currentShape, this.featureShapes);
      case 'shell':
        if (!currentShape) throw new Error(`${feature.name}: shell has no target body`);
        return evaluateShellFeature(this.oc, part, feature, currentShape, this.featureShapes);
      default:
        throw new Error(`M1 runtime does not implement feature type ${feature.type}`);
    }
  }

  private clearShapes(): void {
    const seen = new Set<any>();
    for (const shape of this.featureShapes.values()) {
      if (shape && !seen.has(shape)) {
        seen.add(shape);
        try { shape.delete?.(); } catch { /* best effort WASM wrapper cleanup */ }
      }
    }
    if (this.finalShape && !seen.has(this.finalShape)) try { this.finalShape.delete?.(); } catch { /* best effort */ }
    this.featureShapes.clear();
    this.finalShape = null;
  }

  private assertAlive(): void {
    if (this.disposed) throw new Error('OpenCascadePartRuntime is disposed');
  }
}
