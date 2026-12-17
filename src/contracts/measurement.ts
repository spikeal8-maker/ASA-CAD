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

export type CadMeasurementRequest =
  | { kind: 'model-summary' }
  | {
      kind: 'sketch-entities';
      sketchId: CadSketchId;
      /** Selected sketch entities in click order (at most two). Empty asks for sketch profile only. */
      entityIds: readonly CadSketchEntityId[];
    };

export type CadMeasurementResult =
  | {
      kind: 'model-summary';
      bounds: CadBounds3d;
      volume: number;
      featureCount: number;
    }
  | CadSketchEntitiesResult;

/** Runtime measurement seam. Results are serializable ASA data only. */
export interface CadMeasurementAdapter {
  measure(
    document: Readonly<CadDocument>,
    request: CadMeasurementRequest,
  ): Promise<CadMeasurementResult>;
}
