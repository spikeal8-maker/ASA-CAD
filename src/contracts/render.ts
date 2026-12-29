import type { CadSketchPlaneFrame } from './sketchWorkplane';
import type { CadDocument } from './document';
import type { CadBodyId, CadFeatureId } from './ids';

export interface CadRenderBounds {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

/** Transient face mapping for viewport picking. Never persist faceIndex. */
export interface RevolvedFace {
  center:import('./sketchWorkplane').CadPoint3;
  top:import('./sketchWorkplane').CadPoint3;
  u:import('./sketchWorkplane').CadPoint3;
  v:import('./sketchWorkplane').CadPoint3;
  radii:[number,number];
  angle:number;
}
export interface CadRenderFaceGroup {
  revolution?:RevolvedFace;
  start: number;
  count: number;
  faceIndex: number;
}

/**
 * Kernel-neutral tessellated body. Typed arrays are structured-cloneable and
 * can later move across a Worker boundary without exposing OCC/Three objects.
 */
export interface CircularEdge {
  center: import('./sketchWorkplane').CadPoint3;
  normal: import('./sketchWorkplane').CadPoint3;
  start: import('./sketchWorkplane').CadPoint3;
  end: import('./sketchWorkplane').CadPoint3;
  radius:number;
  sweep:number;
}
export interface CadRenderMesh {
  circles?:CircularEdge[];
  meshId: string;
  /** Committed colour before editor-specific selection and hover effects. */
  color?: string;
  /** Exact extents of this resolved object after cuts, before display triangulation. */
  objectBounds?: CadRenderBounds;
  bodyId?: CadBodyId;
  sourceFeatureId?: CadFeatureId;
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
  faceGroups: CadRenderFaceGroup[];
  /** Expose tangent boundaries deliberately introduced by face splitting. */
  splitSeams?:boolean;
}

export interface CadRenderModel {
  runtimeRevision: string;
  bounds: CadRenderBounds;
  meshes: CadRenderMesh[];
  /** Evaluated support frames. null means that a saved face could not be resolved. */
  sketchPlanes?: Readonly<Record<string, CadSketchPlaneFrame | null>>;
  /** Separate working geometry. Not part of the material, projection or section. */
  objectTools?: CadRenderMesh[];
  /** Editable identities for ASA 3D only. Engineering viewports, exchange,
   * previews and sections always use the evaluated meshes above. */
  objectDisplay?: {meshes:CadRenderMesh[]; sourcesOnly:boolean; isolated?:boolean};
}

/**
 * One transient viewport hit. `faceIndex` and `segmentIndex` are presentation
 * details only; persistent modeling commands must convert the world-space point
 * to an ASA stable reference through CadApplication.captureReference().
 */
export interface CadViewportPick {
  kind: 'face' | 'edge';
  meshId: string;
  bodyId?: CadBodyId;
  sourceFeatureId?: CadFeatureId;
  point: readonly [number, number, number];
  faceIndex?: number;
  segmentIndex?: number;
}

export interface CadRenderModelProvider {
  getRenderModel(
    document: Readonly<CadDocument>,
    options?: { deflection?: number },
  ): CadRenderModel | null;
}
