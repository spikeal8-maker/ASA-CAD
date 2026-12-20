import {cutEnvelope} from './CutEnvelope';
import type { CadSketchProfile } from '../../application/SketchProfile';
import type { CadFeature } from '../../contracts/document';
import type { CadPoint3, CadSketchPlaneFrame } from '../../contracts/sketchWorkplane';
import type { CadRenderModel } from '../../contracts/render';

type Ray = { x: number; y: number; heights: number[] };
type Span = { lo: number; hi: number };
type Limits = { forward: number; reverse: number; envelope: ReturnType<typeof cutEnvelope>; uncertainBelow?: number };
const EPS = 1e-5;
const FLOOR = 1e-4;

/** Probe inside the swept region, including both sides of any islands. Avoid a
 * cut's tessellated rim while recovering the floor of a previous blind cut. */
function rays(profile: CadSketchProfile, editing: boolean): Ray[] {
  const loops = [profile.outer, ...profile.holes];
  let bottom = Infinity, top = -Infinity;
  for (const [, y] of profile.outer.outline) {
    bottom = Math.min(bottom, y);
    top = Math.max(top, y);
  }
  const probes: Ray[] = [];
  const inset = editing ? .09 : .001;
  // Straddle centre lines instead of tracing along a vertical step exactly.
  for (const fraction of [inset, .18, .35, .49, .51, .65, .82, 1 - inset]) {
    const y = bottom + fraction * (top - bottom);
    const crossings: number[] = [];
    for (const { outline } of loops) {
      let [x0, y0] = outline[outline.length - 1]!;
      for (const [x1, y1] of outline) {
        if ((y1 > y) !== (y0 > y)) crossings.push(x0 + (x1 - x0) * (y - y0) / (y1 - y0));
        x0 = x1; y0 = y1;
      }
    }
    crossings.sort((a, b) => a - b);
    for (let i = 1; i < crossings.length; i += 2) {
      const x = crossings[i - 1]!, width = crossings[i]! - x;
      if (width <= EPS) continue;
      for (const f of [inset, .25, .49, .51, .75, 1 - inset]) probes.push({ x: x + width * f, y, heights: [] });
    }
  }
  if (!editing && profile.outer.circle && !profile.holes.length) {
    const {center:[x,y],radius} = profile.outer.circle;
    const d = radius * (1-1e-6), offset = radius * 1e-4;
    // Include the analytic extrema. Polygon vertices can sit just inside a step.
    for (const [dx,dy] of [[d,offset],[-offset,d],[-d,-offset],[offset,-d]]) probes.push({x:x+dx,y:y+dy,heights:[]});
  }
  return probes;
}

/** Intersect lines parallel to the workplane normal in the local (u,v,h)
 * frame. Shared edges can produce duplicate heights, not two crossings. */
function trace(model: CadRenderModel, frame: CadSketchPlaneFrame, probes: Ray[], envelope: Limits['envelope']) {
  const [x, y, z] = frame.origin;
  for (const { positions: p, indices } of model.meshes) {
    const dot = (i: number, axis: CadPoint3) =>
      (p[i] - x) * axis[0] + (p[i+1] - y) * axis[1] + (p[i+2] - z) * axis[2];
    const local = new Float64Array(p.length);
    for (let i = 0; i < p.length; i += 3) {
      local[i] = dot(i, frame.u);
      local[i+1] = dot(i, frame.v);
      local[i+2] = dot(i, frame.normal);
    }
    for (let j = 0; j < indices.length; j += 3) {
      const a = indices[j] * 3, b = indices[j + 1] * 3, c = indices[j + 2] * 3;
      envelope.visit(local,a,b,c);
      const ax = local[a], ay = local[a+1];
      const bx = local[b] - ax, by = local[b+1] - ay, cx = local[c] - ax, cy = local[c+1] - ay;
      const det = bx * cy - by * cx;
      if (Math.abs(det) < 1e-12) continue;
      const minY = ay + Math.min(0, by, cy), maxY = ay + Math.max(0, by, cy);
      for (const ray of probes) {
        if (ray.y < minY || ray.y > maxY) continue;
        const u = ray.x - ax, v = ray.y - ay;
        const s = (u * cy - v * cx) / det, t = (v * bx - u * by) / det;
        if (s >= -1e-9 && t >= -1e-9 && s + t <= 1 + 1e-9)
          ray.heights.push(local[a+2] * (1 - s - t) + s * local[b+2] + t * local[c+2]);
      }
    }
  }
}

function material(model: CadRenderModel, frame: CadSketchPlaneFrame, profile: CadSketchProfile, prior?: CadFeature): Limits | null {
  const probes = rays(profile, !!prior);
  if (!probes.length) return null;
  const envelope=cutEnvelope(profile, prior ? Number(prior.parameters.distance ?? 0) : 0);
  trace(model, frame, probes, envelope);
  const columns: Span[][] = [];
  for (const ray of probes) {
    const hits = ray.heights.sort((a,b) => a-b).filter((h, i, all) => !i || h - all[i-1] > EPS);
    if (!hits.length || hits.length % 2) return null;
    const column: Span[] = [];
    for (let i = 0; i < hits.length; i += 2) column.push({lo: hits[i], hi: hits[i+1]});
    columns.push(column);
  }

  let forward = Infinity, reverse = Infinity, negativeFloor = 0;
  if (prior) {
    // The final mesh is missing the old cut. Only restore an unambiguous,
    // continuous floor at its saved depth, never infer it from overall bounds.
    if (prior.parameters.end !== 'blind') return null;
    const old = Number(prior.parameters.distance);
    const plus = columns.every(c => c.some(s => Math.abs(s.lo - old) < EPS));
    const minus = columns.every(c => c.some(s => Math.abs(s.hi + old) < EPS));
    if (plus === minus) return null;
    // A negative floor proves that the positive side failed the kernel's
    // full-profile test at this depth. Insets can miss a thin overhang.
    if (minus) negativeFloor = old;
    for (const c of columns) {
      if (plus) c.find(s => Math.abs(s.lo - old) < EPS)!.lo = 0;
      else c.find(s => Math.abs(s.hi + old) < EPS)!.hi = 0;
    }
  }
  for (const column of columns) {
    const above = column.find(s => s.lo <= EPS && s.hi > EPS);
    const below = column.find(s => s.hi >= -EPS && s.lo < -EPS);
    forward = Math.min(forward, above?.hi ?? 0);
    reverse = Math.min(reverse, -(below?.lo ?? 0));
  }
  if (negativeFloor && forward + EPS >= negativeFloor + FLOOR) {
    // The sampled columns disagree with the actual floor. A shallower
    // operation could fit either side, so don't guess its direction.
    return {forward:0, reverse:Math.min(reverse,envelope.reverse.hit), uncertainBelow:negativeFloor, envelope};
  }
  return {forward:Math.min(forward,envelope.forward.hit),reverse:Math.min(reverse,envelope.reverse.hit),envelope};
}

/** The kernel has the last word on containment. Mirror its positive-first
 * choice when both directions contain enough material for a blind profile. */
export function cutDirection(model: CadRenderModel, frame: CadSketchPlaneFrame, profile: CadSketchProfile) {
  const cache = new Map<string, Limits | null>();
  return (depth: number, prior?: CadFeature): -1 | 0 | 1 => {
    const key = prior?.id ?? '';
    if (!cache.has(key)) cache.set(key, material(model, frame, profile, prior));
    const limits = cache.get(key);
    if (!limits || depth < (limits.uncertainBelow ?? 0)) return 0;
    if (depth + FLOOR <= limits.forward + EPS) {
      return depth + FLOOR <= limits.envelope.forward.possible + EPS ? 1 : 0;
    }
    if (depth + FLOOR <= limits.reverse + EPS) {
      return depth + FLOOR <= limits.envelope.reverse.possible + EPS ? -1 : 0;
    }
    return 0;
  };
}
