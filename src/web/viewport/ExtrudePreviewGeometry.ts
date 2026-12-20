import type { CadPartDocument, CadSketch } from '../../contracts/document';
import type { CadRenderModel } from '../../contracts/render';
import type { CadSketchPlaneFrame } from '../../contracts/sketchWorkplane';
import { analyzeSketchProfile, type CadProfileLoop } from '../../application/SketchProfile';
import type { ExtrudeOperationController } from '../useExtrudeOperationController';
import { resolveSketchWorkplaneProjection } from './SketchWorkplaneProjection';
import { cutDirection } from './ExtrudeCutMaterial';

type Three = typeof import('three');
type Controls = Pick<ExtrudeOperationController, 'distance' | 'direction' | 'cutEnd' | 'cutDistance'>
  & { editingId?: string | null };

function projectedRange(frame: CadSketchPlaneFrame, model: CadRenderModel) {
  const { normal: [nx, ny, nz], origin: [x, y, z] } = frame;
  let lo = Infinity, hi = -Infinity;
  function include(a: number, b: number, c: number) {
    const h = nx * (a - x) + ny * (b - y) + nz * (c - z);
    lo = Math.min(lo, h);
    hi = Math.max(hi, h);
  }
  const b = model.bounds;
  if (Math.max(Math.abs(nx), Math.abs(ny), Math.abs(nz)) === 1 || !model.meshes.length) {
    include(b.minX, b.minY, b.minZ);
    include(b.maxX, b.maxY, b.maxZ);
  } else {
    // World-space AABB corners can extend far beyond an inclined workplane.
    for (const { positions: p } of model.meshes) {
      for (let i = 0; i < p.length; i += 3) include(p[i], p[i + 1], p[i + 2]);
    }
  }
  return { lo, hi };
}

export function previewProfile(
  part: Readonly<CadPartDocument>, sketch: Readonly<CadSketch>, model: CadRenderModel | null,
) {
  const frame = resolveSketchWorkplaneProjection(sketch.support, part, model);
  if (!frame.modelContextReady) return null;
  const analysis = analyzeSketchProfile(sketch);
  if (!analysis.ok) return null;
  const direction = model && cutDirection(model, frame, analysis.profile);
  function blindDirection(depth: number, id?: string | null) {
    const prior = id ? part.features.find(f => f.id === id && f.type === 'cut-extrude') : undefined;
    if (id && !prior) return 0;
    // Saved blind cuts retain their anchor, even when it was omitted in old files.
    if (prior?.parameters.end === 'blind') {
      if (prior.parameters.anchor !== 'profile') return -1;
    } else if (frame.kind === 'stable-reference') return -1;
    return direction?.(depth, prior) ?? 0;
  }
  return { frame, profile: analysis.profile, range: model ? projectedRange(frame, model) : null, blindDirection };
}
export type PreviewProfile = NonNullable<ReturnType<typeof previewProfile>>;

/** Signed start and actual swept length. The cut ghost shows the tool, before the kernel Boolean. */
export function previewSpan(source: PreviewProfile, cut: boolean, controls: Controls) {
  const distance = cut ? controls.cutDistance : controls.distance;
  if (cut && !source.range) return null;
  const { lo, hi } = source.range ?? { lo: 0, hi: 0 };
  const through = cut && controls.cutEnd === 'through-all';
  const symmetric = !cut && controls.direction === 'symmetric';
  const length = through ? hi - lo : distance;
  if (!(length > 0 && Number.isFinite(length))) return null;
  const direction = cut && !through ? source.blindDirection(distance, controls.editingId) : 1;
  if (!direction) return null;
  const reverse = cut ? through ? source.frame.kind === 'stable-reference' || hi <= 0 : direction < 0
    : controls.direction === 'reverse';
  const start = through ? lo : symmetric ? -length / 2 : reverse ? -length : 0;
  const tip = reverse ? start : start + length;
  return { start, length, tip, slope: symmetric ? .5 : reverse ? -1 : 1, cut, through };
}
export type PreviewSpan = NonNullable<ReturnType<typeof previewSpan>>;

/** One unit-depth mesh per solved sketch. Entering a distance only changes the frame transform. */
export function previewGeometry(three: Three, source: PreviewProfile) {
  const { profile, frame } = source;
  const points = (loop: CadProfileLoop) => loop.outline.map(([x, y]) => new three.Vector2(x, y));
  const shape = new three.Shape(points(profile.outer));
  for (const hole of profile.holes) shape.holes.push(new three.Path(points(hole)));
  const solid = new three.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false, steps: 1 });
  solid.computeBoundingBox();
  const center = solid.boundingBox!.getCenter(new three.Vector3());
  const base = new three.Vector3(...frame.origin);
  const u = new three.Vector3(...frame.u), v = new three.Vector3(...frame.v), normal = new three.Vector3(...frame.normal);
  const anchor = base.clone().addScaledVector(u, center.x).addScaledVector(v, center.y);
  const rotation = new three.Matrix4().makeBasis(u, v, normal);
  return { solid, base, normal, anchor, rotation };
}
