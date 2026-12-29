import type { CadPoint2 } from './sketch';
import type { CadSketchEntityId, CadSketchId } from './ids';

const projections = { 'sketch.project':0, 'sketch.section':0, 'sketch.include':0, 'sketch.spun':0 } as const;
export type SketchProjection=keyof typeof projections;
export const isProjection=(id:string):id is SketchProjection=>Object.prototype.hasOwnProperty.call(projections,id);
export const surfaceModes=['sketch.projectSurface','sketch.intersectionCurve','sketch.isoCurve'] as const;
export type SurfaceMode=typeof surfaceModes[number];
export const spatialCurve=(id:string|null):id is SurfaceMode=>surfaceModes.includes(id as SurfaceMode);

/** Number of picked points for each mode. Zero requests explicit completion. */
export const shapeSteps = {
  ...projections,
  'sketch.point': 1, 'sketch.text': 1,
  'sketch.midpointLine': 2, 'sketch.polyline': 0,
  'sketch.rectangleCenter': 2, 'sketch.rectangle3': 3,
  'sketch.circle2': 2, 'sketch.circle3': 3, 'sketch.circleTan2': 2, 'sketch.circleTan3': 3,
  'sketch.arc3': 3, 'sketch.arcTangent': 2,
  'sketch.polygon': 2, 'sketch.polygonOutside': 2, 'sketch.polygonEdge': 3,
  'sketch.slot': 3, 'sketch.slotOverall': 3, 'sketch.slotCenter': 3,
  'sketch.arcSlot3': 4, 'sketch.arcSlotCenter': 4,
  'sketch.ellipse': 3, 'sketch.spline': 0, 'sketch.controlSpline': 0, 'sketch.conic': 3,
} as const;
export type SketchShape = keyof typeof shapeSteps;
export const isSampled = (mode:SketchShape) =>
  mode==='sketch.ellipse' || mode==='sketch.spline' || mode==='sketch.controlSpline' || mode==='sketch.conic';
export function isSketchShape(id: string | null): id is SketchShape {
  return id !== null && Object.prototype.hasOwnProperty.call(shapeSteps, id);
}
export interface ShapeInput {
  projectedCurves?:(
    {type:'line';data:import('./sketch').CadSketchLineData}|
    {type:'circle';data:import('./sketch').CadSketchCircleData}|
    {type:'arc';data:import('./sketch').CadSketchArcData}
  )[];
  projection?: import('./projectionLinks').ProjectionInput;
  detachProjection?: string;
  sketchId: CadSketchId;
  mode: SketchShape;
  points: readonly CadPoint2[];
  sides?: number;
  /** Diameter for a slot, radius for a tangent circle (mm), or rho for a conic. */
  size?: number;
  segments?: number;
  outlines?: readonly (readonly CadPoint2[])[];
  construction?: boolean;
  lines?: readonly CadSketchEntityId[];
}
