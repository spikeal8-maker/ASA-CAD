import type { CadRenderFaceGroup, CadRenderMesh, CadRenderModel } from '../../contracts/render';
import type { CadSketchPlaneFrame } from '../../contracts/sketchWorkplane';
import type { SketchViewportState } from '../viewport/SketchViewportGeometry';
import { planarDirection } from '../fusion/PressPullPrism';

// A triangle edge that also occurs in the opposite direction is interior.
// The remaining directed rings include the rim of every hole in this face.
function contours(mesh: CadRenderMesh, face: CadRenderFaceGroup) {
  const { indices, positions } = mesh;
  const n = positions.length / 3;
  const rim = new Set<number>();
  const edge = (a: number, b: number) => {
    if (a !== b && !rim.delete(b*n+a)) rim.add(a*n+b);
  };
  for (let i = face.start; i < face.start + face.count; i += 3) {
    const a = indices[i], b = indices[i+1], c = indices[i+2];
    edge(a,b); edge(b,c); edge(c,a);
  }
  const next = new Map<number,number>();
  for (const pair of rim) next.set(Math.floor(pair/n), pair%n);
  const loops: number[][] = [];
  while (next.size) {
    const start = next.keys().next().value!;
    const loop: number[] = [];
    let index = start;
    do {
      const to = next.get(index);
      if (to === undefined) return [];
      loop.push(index);
      next.delete(index);
      index = to;
    } while (index !== start);
    if (loop.length > 2) loops.push(loop);
  }
  return loops;
}

export function projectSupport(model: CadRenderModel, plane: CadSketchPlaneFrame) {
  let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity;
  const { normal, origin, u, v } = plane;
  const paths: string[] = [];
  for (const mesh of model.meshes) {
    const p = mesh.positions;
    for (const face of mesh.faceGroups) {
      if (!face.count) continue;
      const i = 3 * mesh.indices[face.start];
      const depth = (p[i]-origin[0])*normal[0] + (p[i+1]-origin[1])*normal[1] + (p[i+2]-origin[2])*normal[2];
      if (Math.abs(depth) > 1e-6*Math.max(10,Math.hypot(...origin))) continue;
      const axis = planarDirection(mesh, face);
      if (!axis || axis[0]*normal[0]+axis[1]*normal[1]+axis[2]*normal[2] < .999999) continue;
      const loops = contours(mesh, face);
      if (!loops.length) continue;
      const point = (index: number) => {
        const offset = 3*index;
        const x = p[offset]-origin[0], y = p[offset+1]-origin[1], z = p[offset+2]-origin[2];
        const a = x*u[0]+y*u[1]+z*u[2], b = x*v[0]+y*v[1]+z*v[2];
        left = Math.min(left,a); right = Math.max(right,a);
        bottom = Math.min(bottom,b); top = Math.max(top,b);
        return a+','+(-b);
      };
      paths.push(loops.map(loop => 'M'+loop.map(point).join('L')+'Z').join(''));
    }
  }
  if (!paths.length) return null;
  const fit: SketchViewportState = {
    center: [(left+right)/2, (top+bottom)/2],
    span: Math.max(2, Math.max(right-left, top-bottom)*1.35),
  };
  return { paths, fit };
}
