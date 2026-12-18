import type { CadFeature, CadPartDocument, CadSketch } from '../contracts/document';
import type { CadSketchId } from '../contracts/ids';
import { buildSketchProfile, CadSketchProfileError, type CadProfileLoop, type CadSketchProfile } from '../application/SketchProfile';
import { planeFramePoint, type CadPoint3, type CadSketchPlaneFrame } from '../contracts/sketchWorkplane';
import { resolveSketchReferenceFrame } from './OpenCascadeReferenceResolver';
import { profileLoopFace } from './OpenCascadeProfileSolid';

type Vec2 = readonly [number, number];

interface RevolveAxis {
  originLocal: Vec2;
  dirLocal: Vec2;
  origin: CadPoint3;
  dir: CadPoint3;
}

function finiteNumber(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${label} must be a finite number`);
  return value;
}

/** Resolve the serializable Revolve axis in Sketch-local and world coordinates. */
function resolveAxis(sketch: CadSketch, frame: CadSketchPlaneFrame, raw: unknown, reverse: boolean): RevolveAxis {
  let originLocal: Vec2 = [0, 0];
  let dirLocal: Vec2;
  if (raw === 'horizontal') {
    dirLocal = [1, 0];
  } else if (raw === 'vertical') {
    dirLocal = [0, 1];
  } else if (raw && typeof raw === 'object' && typeof (raw as { entityId?: unknown }).entityId === 'string') {
    const entityId = (raw as { entityId: string }).entityId;
    const entity = sketch.entities.find((item) => item.id === entityId);
    if (!entity || entity.type !== 'line') {
      throw new Error('Ось вращения должна ссылаться на отрезок выбранного эскиза.');
    }
    const [ax, ay] = entity.data.from;
    const dx = entity.data.to[0] - ax;
    const dy = entity.data.to[1] - ay;
    const length = Math.hypot(dx, dy);
    if (!(length > 1e-9)) throw new Error('Ось вращения не может иметь нулевую длину.');
    originLocal = [ax, ay];
    dirLocal = [dx / length, dy / length];
  } else {
    throw new Error('Укажите ось вращения: горизонтальную, вертикальную или отрезок эскиза.');
  }
  if (reverse) dirLocal = [-dirLocal[0], -dirLocal[1]];
  const dir: CadPoint3 = [
    frame.u[0] * dirLocal[0] + frame.v[0] * dirLocal[1],
    frame.u[1] * dirLocal[0] + frame.v[1] * dirLocal[1],
    frame.u[2] * dirLocal[0] + frame.v[2] * dirLocal[1],
  ];
  return { originLocal, dirLocal, origin: planeFramePoint(frame, originLocal), dir };
}

/** Reject an axis that passes through the outer contour: the sweep would self-intersect. */
function guardAxis(profile: CadSketchProfile, axis: RevolveAxis, featureName: string): void {
  const [ox, oy] = axis.originLocal;
  const [dx, dy] = axis.dirLocal;
  let min = Infinity;
  let max = -Infinity;
  for (const point of profile.outer.outline) {
    const side = (point[0] - ox) * -dy + (point[1] - oy) * dx;
    if (side < min) min = side;
    if (side > max) max = side;
  }
  const tolerance = Math.max(1e-6, 1e-3 * (max - min));
  if (min < -tolerance && max > tolerance) {
    throw new Error(`${featureName}: ось вращения пересекает профиль. Разместите ось по одну сторону от контура.`);
  }
}

function revolveLoop(oc: any, loop: CadProfileLoop, frame: CadSketchPlaneFrame, axis: RevolveAxis, angle: number, featureName: string): any {
  const face = profileLoopFace(oc, loop, frame);
  const origin = new oc.gp_Pnt_3(...axis.origin);
  const dir = new oc.gp_Dir_4(...axis.dir);
  const ax1 = new oc.gp_Ax1_2(origin, dir);
  const progress = new oc.Message_ProgressRange_1();
  let maker: any;
  try {
    maker = Math.abs(angle - 360) < 1e-6
      ? new oc.BRepPrimAPI_MakeRevol_2(face, ax1, false)
      : new oc.BRepPrimAPI_MakeRevol_1(face, ax1, angle * (Math.PI / 180), false);
    maker.Build(progress);
    if (!maker.IsDone()) throw new Error(`${featureName}: OpenCascade could not revolve the profile`);
    return maker.Shape();
  } finally {
    maker?.delete?.();
    progress.delete?.();
    ax1.delete?.();
    dir.delete?.();
    origin.delete?.();
  }
}

function revolveProfile(oc: any, profile: CadSketchProfile, frame: CadSketchPlaneFrame, axis: RevolveAxis, angle: number, featureName: string): any {
  let solid = revolveLoop(oc, profile.outer, frame, axis, angle, featureName);
  for (const hole of profile.holes) {
    const tool = revolveLoop(oc, hole, frame, axis, angle, featureName);
    const progress = new oc.Message_ProgressRange_1();
    let operation: any;
    try {
      operation = new oc.BRepAlgoAPI_Cut_3(solid, tool, progress);
      operation.Build(new oc.Message_ProgressRange_1());
      if (!operation.IsDone()) throw new Error(`${featureName}: OpenCascade could not cut a profile hole`);
      solid = operation.Shape();
    } finally {
      operation?.delete?.();
      progress.delete?.();
      tool.delete?.();
    }
  }
  return solid;
}

function volume(oc: any, shape: any): number {
  const properties = new oc.GProp_GProps_1();
  try {
    oc.BRepGProp.VolumeProperties_1(shape, properties, true, false, false);
    return properties.Mass();
  } finally {
    properties.delete?.();
  }
}

/** Evaluate additive or cut Revolve for one Part feature; OCC handles stay in runtime. */
export function evaluateRevolveFeature(
  oc: any,
  part: CadPartDocument,
  feature: CadFeature,
  currentShape: any | null,
  featureShapes: ReadonlyMap<string, any>,
  cut: boolean,
): any {
  const sketchId = String(feature.parameters.sketchId) as CadSketchId;
  const sketch = part.sketches.find((item) => item.id === sketchId);
  if (!sketch) throw new Error(`Runtime cannot find sketch ${sketchId}`);
  const frame = resolveSketchReferenceFrame(oc, part, sketch, featureShapes);
  let profile: CadSketchProfile;
  try {
    profile = buildSketchProfile(sketch);
  } catch (error) {
    if (error instanceof CadSketchProfileError) throw new Error(`${sketch.name}: ${error.message}`);
    throw error;
  }
  const angle = finiteNumber(feature.parameters.angle, `${feature.name}.angle`);
  if (!(angle > 0 && angle <= 360)) {
    throw new Error(`${feature.name}: угол вращения должен быть больше 0° и не превышать 360°.`);
  }
  const reverse = Boolean(feature.parameters.reverse);
  const axis = resolveAxis(sketch, frame, feature.parameters.axis, reverse);
  guardAxis(profile, axis, feature.name);
  const tool = revolveProfile(oc, profile, frame, axis, angle, feature.name);
  if (!cut) {
    if (!currentShape) return tool;
    let operation: any;
    try {
      operation = new oc.BRepAlgoAPI_Fuse_3(currentShape, tool, new oc.Message_ProgressRange_1());
      operation.Build(new oc.Message_ProgressRange_1());
      if (!operation.IsDone()) throw new Error(`${feature.name}: OpenCascade union failed`);
      return operation.Shape();
    } finally {
      operation?.delete?.();
      tool.delete?.();
    }
  }
  if (!currentShape) throw new Error(`${feature.name}: cut has no target body`);
  const before = volume(oc, currentShape);
  const progress = new oc.Message_ProgressRange_1();
  let operation: any;
  try {
    operation = new oc.BRepAlgoAPI_Cut_3(currentShape, tool, progress);
    operation.Build(progress);
    if (!operation.IsDone()) throw new Error('Не удалось выполнить операцию вырезания.');
    const result = operation.Shape();
    const after = volume(oc, result);
    if (!(after < before - 1e-9)) {
      result.delete?.();
      throw new Error(`${feature.name}: контур вращения не пересекает материал детали.`);
    }
    return result;
  } finally {
    operation?.delete?.();
    progress.delete?.();
    tool.delete?.();
  }
}
