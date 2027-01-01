import type { CadPoint2 } from './sketch';
import type { CadSketchEntityId, CadSketchId } from './ids';
import { isSketchShape, spatialCurve } from './sketchShapes';

export const sketchChanges = [
  'constraint.smooth',
  'sketch.axisMark','sketch.virtualCorner','sketch.stretch','sketch.toSpline','sketch.rotate',
  'constraint.collinear','constraint.midpoint','constraint.polygon','sketch.blend',
  'sketch.autoDimensions','sketch.autoDatum','sketch.autoFinish',
  'sketch.chamfer','sketch.chamfer2','sketch.chamferAngle','sketch.split',
  'sketch.mirror','sketch.scale','sketch.move','sketch.patternGrid','sketch.patternCircle',
] as const;
export const addsRelation=(mode:string)=>mode.startsWith('constraint.')||mode.startsWith('sketch.auto');
export const twoLines=(mode:string)=>mode.startsWith('sketch.chamfer')||
  ['constraint.collinear','constraint.midpoint','sketch.blend','sketch.virtualCorner'].includes(mode);
export type SketchChange = typeof sketchChanges[number];
export const changesSketch = (id:string|null):id is SketchChange =>
  id!==null && sketchChanges.includes(id as SketchChange);
export const isPointTool = (id:string|null) => isSketchShape(id) || changesSketch(id) || spatialCurve(id);
export interface ChangeInput {
  mode:SketchChange;
  sketchId:CadSketchId;
  curve?:import('./sketchCurves').CurveChange;
  patternId?:string;
  patternAction?:'edit'|'delete'|'detach';
  entityIds:CadSketchEntityId[];
  /** A point on each selected line identifies the retained side of its chamfer. */
  picks:CadPoint2[];
  anchor:CadPoint2;
  copy:boolean;
  /** Explicit vertices of one deformation, in solved sketch coordinates. */
  vertices?:{from:CadPoint2;to:CadPoint2}[];
  values:Record<string,number>;
}
