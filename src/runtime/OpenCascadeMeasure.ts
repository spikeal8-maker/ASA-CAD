import {resolveModelEdge} from './resolveModelEdge';
import {
  captureEdge,
  captureFace,
  resolveFace,
  type EdgeSig,
  type FaceSig,
} from '../../vendor/toubkal/src/services/StableRef';
import { WasmScope } from '../../vendor/toubkal/src/utils/WasmScope';
import type {
  CadMeasurementFailureCode,
  CadSolidEdgeResult,
  CadSolidEdgeSignature,
  CadSolidFaceResult,
  CadSolidFaceSignature,
  CadVec3,
} from '../contracts/measurement';

/** Live shape view kept strictly inside the runtime layer. */
export interface OpenCascadeShapeView {
  oc: any;
  shape: any;
}

export class CadSolidMeasurementError extends Error {
  constructor(readonly code: CadMeasurementFailureCode, message: string) {
    super(message);
    this.name = 'CadSolidMeasurementError';
  }
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isVec3(value: unknown): value is CadVec3 {
  return Array.isArray(value) && value.length === 3 && value.every(isFiniteNumber);
}

function vec3(value: readonly number[]): [number, number, number] {
  return [value[0], value[1], value[2]];
}

function optionalVec3(value: unknown): CadVec3 | undefined {
  if (value === undefined) return undefined;
  if (!isVec3(value)) throw new CadSolidMeasurementError(
    'MEASURE_INVALID_SIGNATURE', 'Measurement signature axis must be a finite 3D vector');
  return [value[0], value[1], value[2]];
}

function edgeSignature(value: CadSolidEdgeSignature): CadSolidEdgeSignature {
  if (!value || value.kind !== 'edge'
    || (value.curve !== 'line' && value.curve !== 'circle' && value.curve !== 'other')
    || !isVec3(value.mid) || !isFiniteNumber(value.length) || value.length <= 0) {
    throw new CadSolidMeasurementError('MEASURE_INVALID_SIGNATURE', 'Invalid edge measurement signature');
  }
  const axis = optionalVec3(value.axis);
  if (value.radius !== undefined && (!isFiniteNumber(value.radius) || value.radius < 0)) {
    throw new CadSolidMeasurementError('MEASURE_INVALID_SIGNATURE', 'Invalid edge measurement radius');
  }
  return {
    kind: 'edge', curve: value.curve, mid: vec3(value.mid), length: value.length,
    ...(axis ? { axis } : {}),
    ...(value.radius !== undefined ? { radius: value.radius } : {}),
  };
}

function faceSignature(value: CadSolidFaceSignature): CadSolidFaceSignature {
  if (!value || value.kind !== 'face'
    || (value.surf !== 'plane' && value.surf !== 'cylinder' && value.surf !== 'other')
    || !isVec3(value.centroid) || !isFiniteNumber(value.area) || value.area <= 0) {
    throw new CadSolidMeasurementError('MEASURE_INVALID_SIGNATURE', 'Invalid face measurement signature');
  }
  const axis = optionalVec3(value.axis);
  if (value.radius !== undefined && (!isFiniteNumber(value.radius) || value.radius < 0)) {
    throw new CadSolidMeasurementError('MEASURE_INVALID_SIGNATURE', 'Invalid face measurement radius');
  }
  return {
    kind: 'face', surf: value.surf, centroid: vec3(value.centroid), area: value.area,
    ...(axis ? { axis } : {}),
    ...(value.radius !== undefined ? { radius: value.radius } : {}),
  };
}

function pickPoint(value: unknown): [number, number, number] {
  if (!isVec3(value)) throw new CadSolidMeasurementError(
    'MEASURE_INVALID_PICK', 'A finite 3D pick point or topology signature is required');
  return [value[0], value[1], value[2]];
}

function shapeView(view: OpenCascadeShapeView | null | undefined): OpenCascadeShapeView {
  if (!view?.oc || !view.shape) throw new CadSolidMeasurementError(
    'MEASURE_NO_MODEL', 'Model has no measurable B-Rep result');
  return view;
}

function shapeDiagonal(oc: any, shape: any): number {
  const box = new oc.Bnd_Box_1();
  try {
    oc.BRepBndLib.AddOptimal(shape, box, false, false);
    const min = box.CornerMin();
    const max = box.CornerMax();
    try {
      return Math.hypot(max.X() - min.X(), max.Y() - min.Y(), max.Z() - min.Z());
    } finally {
      try { min.delete?.(); } catch { /* best effort */ }
      try { max.delete?.(); } catch { /* best effort */ }
    }
  } finally {
    try { box.delete?.(); } catch { /* best effort */ }
  }
}

function subShapeMap(oc: any, shape: any, enumeration: any): any {
  const map = new oc.TopTools_IndexedMapOfShape_1();
  const scope = new WasmScope();
  try {
    const explorer = scope.keep(new oc.TopExp_Explorer_2(
      shape, enumeration, oc.TopAbs_ShapeEnum.TopAbs_SHAPE));
    while (explorer.More()) {
      const current = explorer.Current();
      try { map.Add(current); } finally { try { current.delete(); } catch { /* best effort */ } }
      explorer.Next();
    }
    return map;
  } catch (error) {
    map.delete();
    throw error;
  } finally {
    scope.free();
  }
}

function subShape(map: any, ordinal: number, cast: (key: any) => any): any {
  const key = map.FindKey(ordinal + 1);
  try { return cast(key); } finally { try { key.delete(); } catch { /* best effort */ } }
}

/** Nearest deduped face to a viewport pick point, mirroring StableRef captureFaceAtPoint indices. */
function nearestFace(oc: any, shape: any, point: readonly [number, number, number]): {
  index: number;
  distance: number;
} {
  const map = subShapeMap(oc, shape, oc.TopAbs_ShapeEnum.TopAbs_FACE);
  const scope = new WasmScope();
  let best = -1;
  let bestDistance = Infinity;
  try {
    const pnt = scope.keep(new oc.gp_Pnt_3(point[0], point[1], point[2]));
    const vertex = scope.keep(scope.keep(new oc.BRepBuilderAPI_MakeVertex(pnt)).Vertex());
    const count = map.Extent();
    for (let i = 1; i <= count; i++) {
      const item = new WasmScope();
      try {
        const face = item.keep(subShape(map, i - 1, (key: any) => oc.TopoDS.Face_1(key)));
        const distance = item.keep(new oc.BRepExtrema_DistShapeShape_1());
        distance.LoadS1(vertex);
        distance.LoadS2(face);
        distance.Perform(item.keep(new oc.Message_ProgressRange_1()));
        if (distance.IsDone() && distance.Value() < bestDistance) {
          bestDistance = distance.Value();
          best = i - 1;
        }
      } catch { /* unmeasurable face */ } finally {
        item.free();
      }
    }
  } finally {
    scope.free();
    try { map.delete(); } catch { /* best effort */ }
  }
  return { index: best, distance: bestDistance };
}

/** Nearest deduped edge (true BRepExtrema distance, not centroid distance) to a pick point. */
function nearestEdge(oc: any, shape: any, point: readonly [number, number, number]): {
  index: number;
  distance: number;
} {
  const map = subShapeMap(oc, shape, oc.TopAbs_ShapeEnum.TopAbs_EDGE);
  const scope = new WasmScope();
  let best = -1;
  let bestDistance = Infinity;
  try {
    const pnt = scope.keep(new oc.gp_Pnt_3(point[0], point[1], point[2]));
    const vertex = scope.keep(scope.keep(new oc.BRepBuilderAPI_MakeVertex(pnt)).Vertex());
    const count = map.Extent();
    for (let i = 1; i <= count; i++) {
      const item = new WasmScope();
      try {
        const edge = item.keep(subShape(map, i - 1, (key: any) => oc.TopoDS.Edge_1(key)));
        const distance = item.keep(new oc.BRepExtrema_DistShapeShape_1());
        distance.LoadS1(vertex);
        distance.LoadS2(edge);
        distance.Perform(item.keep(new oc.Message_ProgressRange_1()));
        if (distance.IsDone() && distance.Value() < bestDistance) {
          bestDistance = distance.Value();
          best = i - 1;
        }
      } catch { /* unmeasurable edge */ } finally {
        item.free();
      }
    }
  } finally {
    scope.free();
    try { map.delete(); } catch { /* best effort */ }
  }
  return { index: best, distance: bestDistance };
}

function pickTolerance(diagonal: number): number {
  return Math.max(0.25, Number.isFinite(diagonal) ? diagonal * 0.01 : 0.25);
}

// StableRef may use display triangles for matching. Read the measured value
// from the underlying B-Rep even when a coarse mesh is already attached.
function property(oc: any, shape: any, index: number, face: boolean): number {
  const scope = new WasmScope();
  try {
    const type = oc.TopAbs_ShapeEnum;
    const map = scope.keep(subShapeMap(oc, shape, face ? type.TopAbs_FACE : type.TopAbs_EDGE));
    const item = scope.keep(map.FindKey(index + 1));
    const props = scope.keep(new oc.GProp_GProps_1());
    if (face) oc.BRepGProp.SurfaceProperties_1(item, props, false, false);
    else oc.BRepGProp.LinearProperties(item, props, false, false);
    return props.Mass();
  } finally { scope.free(); }
}

function edgeResult(signature: EdgeSig, length: number): CadSolidEdgeResult {
  if (!Number.isFinite(length) || length <= 0) throw new CadSolidMeasurementError(
    'MEASURE_EDGE_NOT_FOUND', 'Measured edge has no positive finite length');
  // Match against the exact edge after a rebuild, independent of any display mesh at pick time.
  const clean = edgeSignature({ ...signature, length });
  return { kind: 'solid-edge', entity: 'edge', length, curve: clean.curve, signature: clean };
}

function faceResult(signature: FaceSig, area: number): CadSolidFaceResult {
  const clean = faceSignature(signature);
  if (!Number.isFinite(area) || area <= 0) throw new CadSolidMeasurementError(
    'MEASURE_FACE_NOT_FOUND', 'Measured face has no positive finite area');
  return { kind: 'solid-face', entity: 'face', area, surf: clean.surf, signature: clean };
}

function edgeFailure(reason: string | undefined): never {
  if (reason === 'no candidates') throw new CadSolidMeasurementError(
    'MEASURE_EDGE_NOT_FOUND', 'Edge is missing from the current model');
  if (reason?.startsWith('ambiguous')) throw new CadSolidMeasurementError(
    'MEASURE_EDGE_AMBIGUOUS', 'Edge reference is ambiguous in the current model');
  if (reason?.includes('tolerance')) throw new CadSolidMeasurementError(
    'MEASURE_EDGE_CHANGED', 'Edge changed beyond stable-reference tolerance');
  throw new CadSolidMeasurementError(
    'MEASURE_EDGE_NOT_FOUND', `Edge could not be resolved: ${reason ?? 'unknown reason'}`);
}

function faceFailure(reason: string | undefined): never {
  if (reason === 'no candidates') throw new CadSolidMeasurementError(
    'MEASURE_FACE_NOT_FOUND', 'Face is missing from the current model');
  if (reason?.startsWith('ambiguous')) throw new CadSolidMeasurementError(
    'MEASURE_FACE_AMBIGUOUS', 'Face reference is ambiguous in the current model');
  if (reason?.includes('tolerance')) throw new CadSolidMeasurementError(
    'MEASURE_FACE_CHANGED', 'Face changed beyond stable-reference tolerance');
  throw new CadSolidMeasurementError(
    'MEASURE_FACE_NOT_FOUND', `Face could not be resolved: ${reason ?? 'unknown reason'}`);
}

export function measureSolidEdge(
  view: OpenCascadeShapeView | null | undefined,
  request: { point?: CadVec3; signature?: CadSolidEdgeSignature },
): CadSolidEdgeResult {
  const { oc, shape } = shapeView(view);
  if (request.signature !== undefined) {
    const reference = edgeSignature(request.signature);
    const stable: EdgeSig = {
      kind: 'edge', curve: reference.curve,
      mid: [reference.mid[0], reference.mid[1], reference.mid[2]],
      length: reference.length,
      ...(reference.axis ? { axis: [reference.axis[0], reference.axis[1], reference.axis[2]] } : {}),
      ...(reference.radius !== undefined ? { radius: reference.radius } : {}),
    };
    const resolved = resolveModelEdge(oc, shape, stable);
    if (resolved.rejected || resolved.index < 0) edgeFailure(resolved.reason);
    const signature = captureEdge(oc, shape, resolved.index);
    if (!signature) throw new CadSolidMeasurementError(
      'MEASURE_EDGE_NOT_FOUND', 'Resolved edge is missing from the current model');
    return edgeResult(signature, property(oc, shape, resolved.index, false));
  }
  const point = pickPoint(request.point);
  const nearest = nearestEdge(oc, shape, point);
  if (nearest.index < 0) throw new CadSolidMeasurementError(
    'MEASURE_EDGE_NOT_FOUND', 'Model contains no measurable edges');
  if (!(nearest.distance <= pickTolerance(shapeDiagonal(oc, shape)))) throw new CadSolidMeasurementError(
    'MEASURE_INVALID_PICK', 'Pick point is not on an edge of the current model');
  const signature = captureEdge(oc, shape, nearest.index);
  if (!signature) throw new CadSolidMeasurementError(
    'MEASURE_EDGE_NOT_FOUND', 'Picked edge is missing from the current model');
  return edgeResult(signature, property(oc, shape, nearest.index, false));
}

export function measureSolidFace(
  view: OpenCascadeShapeView | null | undefined,
  request: { point?: CadVec3; signature?: CadSolidFaceSignature },
): CadSolidFaceResult {
  const { oc, shape } = shapeView(view);
  if (request.signature !== undefined) {
    const reference = faceSignature(request.signature);
    const stable: FaceSig = {
      kind: 'face', surf: reference.surf,
      centroid: [reference.centroid[0], reference.centroid[1], reference.centroid[2]],
      area: reference.area,
      ...(reference.axis ? { axis: [reference.axis[0], reference.axis[1], reference.axis[2]] } : {}),
      ...(reference.radius !== undefined ? { radius: reference.radius } : {}),
    };
    const resolved = resolveFace(oc, shape, stable);
    if (resolved.rejected || resolved.index < 0) faceFailure(resolved.reason);
    const signature = captureFace(oc, shape, resolved.index);
    if (!signature) throw new CadSolidMeasurementError(
      'MEASURE_FACE_NOT_FOUND', 'Resolved face is missing from the current model');
    return faceResult(signature, property(oc, shape, resolved.index, true));
  }
  const point = pickPoint(request.point);
  const nearest = nearestFace(oc, shape, point);
  if (nearest.index < 0) throw new CadSolidMeasurementError(
    'MEASURE_FACE_NOT_FOUND', 'Model contains no measurable faces');
  if (!(nearest.distance <= pickTolerance(shapeDiagonal(oc, shape)))) throw new CadSolidMeasurementError(
    'MEASURE_INVALID_PICK', 'Pick point is not on a face of the current model');
  const signature = captureFace(oc, shape, nearest.index);
  if (!signature) throw new CadSolidMeasurementError(
    'MEASURE_FACE_NOT_FOUND', 'Picked face is missing from the current model');
  return faceResult(signature, property(oc, shape, nearest.index, true));
}
