import type { CadDocument } from './document';
import type { CadSketchEntityId, CadSketchId } from './ids';

export interface CadBounds3d {
  min: readonly [number, number, number];
  max: readonly [number, number, number];
}

export type CadSketchEntityKind = 'line' | 'circle' | 'arc';

export interface CadSketchEntityMeasurement {
  entityId: CadSketchEntityId;
  entityType: CadSketchEntityKind;
  /** Segment length or arc length, never both. */
  length?: number;
  radius?: number;
  diameter?: number;
  /** Full circumference for a circle entity. */
  circumference?: number;
  /** Area for a closed circle entity. */
  area?: number;
  arcLength?: number;
  sweepDegrees?: number;
  chord?: number;
  center?: readonly [number, number];
  start?: readonly [number, number];
  end?: readonly [number, number];
}

export interface CadSketchPairMeasurement {
  entityIds: readonly [CadSketchEntityId, CadSketchEntityId];
  entityTypes: readonly [CadSketchEntityKind, CadSketchEntityKind];
  /** Minimum 2D distance between the two selected entities (mm). */
  minDistance: number;
  /** Acute angle between two line directions (degrees), absent for other pairs. */
  angleDegrees?: number;
}

export interface CadSketchEntitiesResult {
  kind: 'sketch-entities';
  sketchId: CadSketchId;
  entities: readonly CadSketchEntityMeasurement[];
  pair?: CadSketchPairMeasurement;
  /** Net closed profile area of the active sketch (outer minus holes), when computable. */
  profileArea?: number;
}

export type CadVec3 = readonly [number, number, number];
export type CadSolidEdgeCurveKind = 'line' | 'circle' | 'other';
export type CadSolidFaceSurfaceKind = 'plane' | 'cylinder' | 'other';

/** Serializable geometric topology signature (never a native pointer/ordinal). */
export interface CadSolidEdgeSignature {
  kind: 'edge';
  curve: CadSolidEdgeCurveKind;
  mid: CadVec3;
  length: number;
  axis?: CadVec3;
  radius?: number;
}

/** Serializable geometric topology signature (never a native pointer/ordinal). */
export interface CadSolidFaceSignature {
  kind: 'face';
  surf: CadSolidFaceSurfaceKind;
  centroid: CadVec3;
  area: number;
  axis?: CadVec3;
  radius?: number;
}

export type CadSolidTopologySignature = CadSolidEdgeSignature | CadSolidFaceSignature;

export type CadMeasurementFailureCode =
  | 'MEASURE_NO_MODEL'
  | 'MEASURE_RECOMPUTE_FAILED'
  | 'MEASURE_INVALID_PICK'
  | 'MEASURE_INVALID_SIGNATURE'
  | 'MEASURE_EDGE_NOT_FOUND'
  | 'MEASURE_EDGE_AMBIGUOUS'
  | 'MEASURE_EDGE_CHANGED'
  | 'MEASURE_FACE_NOT_FOUND'
  | 'MEASURE_FACE_AMBIGUOUS'
  | 'MEASURE_FACE_CHANGED';

export interface CadSolidEdgeResult {
  kind: 'solid-edge';
  entity: 'edge';
  /** Edge length in document units (mm). */
  length: number;
  curve: CadSolidEdgeCurveKind;
  signature: CadSolidEdgeSignature;
}

export interface CadSolidFaceResult {
  kind: 'solid-face';
  entity: 'face';
  /** Face area in document units squared (mm²). */
  area: number;
  surf: CadSolidFaceSurfaceKind;
  signature: CadSolidFaceSignature;
}

export interface CollisionReport {
  solids:number;
  pairs:Array<{a:number;b:number;volume:number;center?:CadVec3}>;
}
/** Per-face UV and principal curvature samples. Never saved in a project. */
export interface SurfaceReport {
  positions:Float32Array;
  normals:Float32Array;
  uv:Float32Array;
  curvature:Float32Array;
  indices:Uint32Array;
  singular:number;
}
export type CadMeasurementRequest =
  | { kind: 'model-summary';inspect?:'interference'|'surface' }
  | {
      kind: 'sketch-entities';
      sketchId: CadSketchId;
      /** Selected sketch entities in click order (at most two). Empty asks for sketch profile only. */
      entityIds: readonly CadSketchEntityId[];
    }
  | {
      kind: 'solid-edge';
      /** Initial viewport pick point; captured transiently into a topology signature. */
      point?: CadVec3;
      /** Re-resolve a previously captured serializable edge signature on the current model. */
      signature?: CadSolidEdgeSignature;
    }
  | {
      kind: 'solid-face';
      /** Initial viewport pick point; captured transiently into a topology signature. */
      point?: CadVec3;
      /** Re-resolve a previously captured serializable face signature on the current model. */
      signature?: CadSolidFaceSignature;
    };

export type CadMeasurementResult =
  | {
      kind: 'model-summary';
      bounds: CadBounds3d;
      volume: number;
      /** Uniform-density centroid of the evaluated solid in document units. */
      centerOfMass?: CadVec3;
      collisions?:CollisionReport;
      surface?:SurfaceReport;
      featureCount: number;
    }
  | CadSketchEntitiesResult
  | CadSolidEdgeResult
  | CadSolidFaceResult;

/** Runtime measurement seam. Results are serializable ASA data only. */
export interface CadMeasurementAdapter {
  measure(
    document: Readonly<CadDocument>,
    request: CadMeasurementRequest,
  ): Promise<CadMeasurementResult>;
}
