import type { CadPartDocument, CadSketch } from '../../contracts/document';
import type { OperationField } from '../../contracts/operationFields';
import type { CadSketchEntityId } from '../../contracts/ids';
import type { CadSketchCircleData } from '../../contracts/sketch';
import type { CadRenderModel } from '../../contracts/render';
import type { CadSketchPlaneFrame } from '../../contracts/sketchWorkplane';
import { analyzePrismProfiles, type CadProfileLoop } from '../../application/SketchProfile';
import { refreshSketchPatterns } from '../../contracts/sketchPatterns';
import type { ExtrudeOperationController } from '../useExtrudeOperationController';
import { resolveSketchWorkplaneProjection } from './SketchWorkplaneProjection';
import { cutDirection } from './ExtrudeCutMaterial';

type Three = typeof import('three');
import {prismHeight,prismVector} from '../../contracts/PrismLimits';
type Controls = Pick<ExtrudeOperationController, 'distance' | 'direction' | 'cutEnd' | 'cutDistance' | 'limits' | 'stops'>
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
  const analysis = analyzePrismProfiles(sketch);
  if (!analysis.ok) return null;
  const profiles=analysis.profiles;
  const directions = model && profiles.map(profile=>cutDirection(model, frame, profile));
  function blindDirection(depth: number, id?: string | null) {
    const prior = id ? part.features.find(f => f.id === id && f.type === 'cut-extrude') : undefined;
    if (id && !prior) return 0;
    // Saved blind cuts retain their anchor, even when it was omitted in old files.
    if (prior?.parameters.end === 'blind') {
      if (prior.parameters.anchor !== 'profile') return -1;
    } else if (frame.kind === 'stable-reference') return -1;
    const sign=directions?.[0](depth,prior)??0;
    return sign&&directions?.every(fn=>fn(depth,prior)===sign)?sign:0;
  }
  return { frame, profile:profiles[0], profiles, range: model ? projectedRange(frame, model) : null, blindDirection };
}
export type PreviewProfile = NonNullable<ReturnType<typeof previewProfile>>;

/** Draft only the editable circle data on the solved sketch. Existing drivers,
 * references, and the sketch used by the document stay untouched. */
export function previewCircles(
  part: Readonly<CadPartDocument>, sketch: Readonly<CadSketch>, model: CadRenderModel | null,
  base: PreviewProfile, fields: readonly OperationField[],
) {
  const circles = new Map<CadSketchEntityId,CadSketchCircleData>();
  for (const e of sketch.entities) if (e.type === 'circle') circles.set(e.id,{...e.data});
  let changed = false;
  for (const {circle, coordinate, value} of fields) {
    if (!circle) continue;
    const data = circles.get(circle);
    if (!data || !Number.isFinite(value) || Math.abs(value) > 100000) return null;
    if (coordinate === undefined) {
      if (value <= 0) return null;
      changed ||= data.diameter !== value;
      data.diameter = value;
    } else {
      const [x,y] = data.center;
      changed ||= data.center[coordinate] !== value;
      data.center = coordinate === 0 ? [value,y] : [x,value];
    }
  }
  if (!changed) return base;
  const entities = sketch.entities.map(e => e.type === 'circle' ? {...e, data: circles.get(e.id)!} : e);
  const copy={...sketch, entities};
  refreshSketchPatterns(copy);
  const draft = previewProfile(part,copy,model);
  // Match editOperation: a hole cannot silently become the outside boundary.
  return draft && draft.profiles.length===base.profiles.length&&draft.profiles.every((p,i)=>
    p.outer.circle?.entityId===base.profiles[i].outer.circle?.entityId)?draft:null;
}

/** Signed start and actual swept length. The cut ghost shows the tool, before the kernel Boolean. */
export function previewSpan(source: PreviewProfile, cut: boolean, controls: Controls) {
  const distance = cut ? controls.cutDistance : controls.distance;
  if (cut && !source.range) return null;
  const { lo, hi } = source.range ?? { lo: 0, hi: 0 };
  const through = cut && controls.cutEnd === 'through-all';
  const symmetric = !cut && controls.direction === 'symmetric';
  const back=cut||symmetric?0:controls.limits?.backDistance??0;
  const length = through ? hi - lo : distance+back;
  if (!(length > 0 && Number.isFinite(length))) return null;
  const direction = cut && !through ? source.blindDirection(distance, controls.editingId) : 1;
  if (!direction) return null;
  const reverse = cut ? through ? source.frame.kind === 'stable-reference' || hi <= 0 : direction < 0
    : controls.direction === 'reverse';
  const start = through ? lo : symmetric ? -length / 2 : reverse ? -distance : back?-back:0;
  const tip = reverse ? start : start + length;
  return { start, length, tip, slope: symmetric ? .5 : reverse ? -1 : 1, cut, through };
}
export type PreviewSpan = NonNullable<ReturnType<typeof previewSpan>>;

/** One unit-depth mesh per solved sketch. Entering a distance only changes the frame transform. */
export function previewGeometry(three: Three, source: PreviewProfile,controls?:Controls) {
  const { profiles, frame } = source;
  const points = (loop: CadProfileLoop) => loop.outline.map(([x, y]) => new three.Vector2(x, y));
  const shapes=profiles.map(profile=>{
    const shape = new three.Shape(points(profile.outer));
    for (const hole of profile.holes) shape.holes.push(new three.Path(points(hole)));
    return shape;
  });
  const solid = new three.ExtrudeGeometry(shapes, { depth: 1, bevelEnabled: false, steps: 1 });
  const limits=controls?.limits;
  let blocked=false;
  if(controls&&limits&&(limits.slopeU||limits.slopeV||limits.endPlane)){
    const position=solid.getAttribute('position'),span=previewSpan(source,false,controls);
    const stop=controls.stops?.find(s=>s.id===limits.endPlane);
    const reverse=controls.direction==='reverse';
    try{
      const height=stop&&prismHeight(stop,frame,prismVector(frame,limits));
      if(span)for(let i=0;i<position.count;i++){
        const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
        const tip=!!z!==reverse;
        const travel=height&&tip?height(x,y):span.start+z*span.length;
        if(height&&tip&&travel*(reverse?-1:1)<=1e-6)blocked=true;
        if(!Number.isFinite(travel)||!Number.isFinite(limits.slopeU??0)||!Number.isFinite(limits.slopeV??0)){blocked=true;break;}
        position.setXYZ(i,x+travel*(limits.slopeU??0),y+travel*(limits.slopeV??0),(travel-span.start)/span.length);
      }
      solid.computeVertexNormals();
    }catch{blocked=true;}
  }
  solid.computeBoundingBox();
  const center = solid.boundingBox!.getCenter(new three.Vector3());
  const base = new three.Vector3(...frame.origin);
  const u = new three.Vector3(...frame.u), v = new three.Vector3(...frame.v), normal = new three.Vector3(...frame.normal);
  const anchor = base.clone().addScaledVector(u, center.x).addScaledVector(v, center.y);
  const rotation = new three.Matrix4().makeBasis(u, v, normal);
  return { solid, base, normal, anchor, rotation,blocked };
}
