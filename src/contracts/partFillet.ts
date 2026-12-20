import { cross, dot, minus, plus, type V3 } from './spatial';
import type { CadPartDocument } from './document';
import type { CadStableReferenceId } from './ids';

/** Starting the tool requires a solid. Its edge is captured only after a pick. */
export function filletTarget(part: Readonly<CadPartDocument>): boolean {
  return part.bodies.some(body => body.visible) && part.features.some(feature => !feature.suppressed);
}

/** Existing documents may have multiple edges. Every one must resolve to an
 * edge reference. Source ownership and geometric matching are checked on replay. */
export function validatePartFillet(part: Readonly<CadPartDocument>, radius: unknown,
  references: readonly CadStableReferenceId[]) {
  if (typeof radius !== 'number' || !Number.isFinite(radius) || radius <= 0) {
    throw Error('Радиус скругления должен быть больше нуля');
  }
  if (!Array.isArray(references) || !references.length || new Set(references).size !== references.length) {
    throw Error('Выберите ребро для скругления без повторов');
  }
  for (const id of references) {
    const ref = part.stableReferences.find(item => item.id === id);
    if (ref?.locator?.kind !== 'edge') throw Error('Для скругления нужна ссылка на ребро');
  }
}

type Plane = { axis: V3; centroid: V3; area: number };
const vector = (v: unknown): v is V3 => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);

/** Find the opposed faces without depending on pick order or model orientation. */
export function fullFilletFrame(locators: readonly unknown[]) {
  if (locators.length !== 3) throw Error('Выберите две боковые грани и торец');
  const planes: Plane[] = locators.map(value => {
    const f = value as Partial<Plane> & {kind?:string;surf?:string};
    if (f?.kind !== 'face' || f.surf !== 'plane' || !vector(f.axis) || !vector(f.centroid) ||
        Math.abs(Math.hypot(...f.axis)-1)>1e-7 || !Number.isFinite(f.area) || !(f.area!>0))
      throw Error('Для полного скругления нужны три плоские грани');
    return {axis:f.axis, centroid:f.centroid, area:f.area!};
  });
  for (let end=0;end<3;end++) {
    const a=(end+1)%3, b=(end+2)%3;
    const x=planes[end].axis, y=planes[a].axis;
    if (Math.hypot(...plus(y,planes[b].axis))>1e-7 || Math.abs(dot(x,y))>1e-7) continue;
    const origin=planes[end].centroid;
    const radius=dot(minus(planes[a].centroid,planes[b].centroid), y)/2;
    if (radius<=1e-6 || Math.abs(dot(minus(planes[a].centroid,origin),y)-radius)>1e-5) continue;
    return {x,y,z:cross(x,y),origin,radius,length:planes[end].area/(2*radius),end,a,b};
  }
  throw Error('Выберите две противоположные параллельные грани и перпендикулярный им торец');
}

export function validateFullFillet(part: Readonly<CadPartDocument>, references: readonly CadStableReferenceId[]) {
  if (!Array.isArray(references) || new Set(references).size!==3) throw Error('Выберите три разные грани');
  fullFilletFrame(references.map(id=>part.stableReferences.find(ref=>ref.id===id)?.locator));
}
