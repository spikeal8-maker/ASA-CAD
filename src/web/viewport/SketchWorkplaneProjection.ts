import type { CadRenderModel } from '../../contracts/render';
import type { CadPartDocument, CadPoint2, CadSketchSupport } from '../../contracts/document';
import type { CadPlaneName } from '../../contracts/commands';
import type { CadStableReferenceId } from '../../contracts/ids';
import {supportFrame} from '../../contracts/construction';
import { originPlaneFrame, sketchPlaneFrame, type CadSketchPlaneFrame } from '../../contracts/sketchWorkplane';

export type { CadPoint3 } from '../../contracts/sketchWorkplane';
import type { CadPoint3 } from '../../contracts/sketchWorkplane';

export interface ResolvedOriginWorkplaneProjection {
  kind: 'origin-plane';
  support: CadPlaneName;
  origin: CadPoint3;
  u: CadPoint3;
  v: CadPoint3;
  normal: CadPoint3;
  modelContextReady: true;
}

export interface UnresolvedStableReferenceWorkplaneProjection {
  kind: 'stable-reference';
  support: CadStableReferenceId;
  modelContextReady: false;
}

export type SketchWorkplaneProjection =
  | ResolvedOriginWorkplaneProjection
  | (CadSketchPlaneFrame & { kind: 'stable-reference'; support: CadStableReferenceId; modelContextReady: true })
  | UnresolvedStableReferenceWorkplaneProjection;

const vector = (value: unknown): value is CadPoint3 =>
  Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);

/** A freshly captured face may precede the next render revision. Its exact
 * signature uses the same plane convention as the kernel. A later evaluated
 * frame takes precedence, including an explicit resolution failure. */
export function resolveSketchWorkplaneProjection(
  support: CadSketchSupport,
  document?: Readonly<Pick<CadPartDocument, 'stableReferences'|'constructions'>>,
  model?: Pick<CadRenderModel, 'sketchPlanes'> | null,
): SketchWorkplaneProjection {
  if (support === 'XY' || support === 'XZ' || support === 'YZ') {
    // One frame definition shared with the B-Rep runtime (contracts/sketchWorkplane).
    const plane = support as CadPlaneName;
    return { kind: 'origin-plane', support: plane, ...originPlaneFrame(plane), modelContextReady: true };
  }
  const id = support as CadStableReferenceId;
  let frame = model?.sketchPlanes?.[id];
  if (frame === undefined) {
    const ref = document?.stableReferences.find(ref => ref.id === id);
    if(document&&ref)frame=supportFrame(document,ref);
    const face=ref?.locator;
    if (face?.kind === 'face' && face.surf === 'plane' && vector(face.axis)
      && Math.hypot(...face.axis) > 1e-9 && vector(face.centroid)) {
      frame = sketchPlaneFrame(face.axis, face.centroid);
    }
  }
  if (frame) return { kind: 'stable-reference', support: id, ...frame, modelContextReady: true };
  return {
    kind: 'stable-reference',
    support: support as CadStableReferenceId,
    modelContextReady: false,
  };
}

export function sketchPointToModelPoint(
  projection: SketchWorkplaneProjection,
  point: CadPoint2,
): CadPoint3 | null {
  if (!projection.modelContextReady) return null;
  const [x, y] = point;
  return [
    projection.origin[0] + projection.u[0] * x + projection.v[0] * y,
    projection.origin[1] + projection.u[1] * x + projection.v[1] * y,
    projection.origin[2] + projection.u[2] * x + projection.v[2] * y,
  ];
}
