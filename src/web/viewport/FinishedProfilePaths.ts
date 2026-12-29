import type { PerspectiveCamera } from 'three';
import type { CadPoint2, CadSketch, CadPartDocument } from '../../contracts/document';
import type { CadPoint3 } from '../../contracts/sketchWorkplane';
import { planeFramePoint } from '../../contracts/sketchWorkplane';
import type { CadRenderModel } from '../../contracts/render';
import { resolveSketchWorkplaneProjection } from './SketchWorkplaneProjection';
import { analyzePrismProfiles } from '../../application/SketchProfile';

function sample(center: CadPoint2, radius: number, start = 0, end = 2*Math.PI): CadPoint2[] {
  const n = Math.max(4, Math.ceil(Math.abs(end-start)*20));
  return Array.from({length:n+1}, (_,i) => {
    const a = start+(end-start)*i/n;
    return [center[0]+radius*Math.cos(a),center[1]+radius*Math.sin(a)];
  });
}

export function profilePaths(doc: CadPartDocument, sketch: Readonly<CadSketch>, model: CadRenderModel | null) {
  const plane = resolveSketchWorkplaneProjection(sketch.support,doc,model);
  if (!plane.modelContextReady || !sketch.entities.length) return null;
  const result = analyzePrismProfiles(sketch);
  const paths: CadPoint3[][] = [];
  const add = (points: CadPoint2[]) => paths.push(points.map(p => planeFramePoint(plane,p)));
  if (result.ok) {
    for (const loop of result.profiles.flatMap(p=>[p.outer,...p.holes])) {
      add(loop.circle ? sample(loop.circle.center,loop.circle.radius) : loop.outline);
    }
  } else {
    // Open sketches stay selectable by their strokes, without inventing a closing segment.
    for (const item of sketch.entities) {
      if (item.type === 'line') add([item.data.from,item.data.to]);
      if (item.type === 'circle') add(sample(item.data.center,item.data.diameter/2));
      if (item.type === 'arc') add(sample(item.data.center,item.data.radius,item.data.startAngle,item.data.endAngle));
    }
  }
  return { sketch, paths, closed:result.ok, plane };
}
export type DisplayProfile = NonNullable<ReturnType<typeof profilePaths>>;

/** Apply the current WebGL camera, including perspective and resized viewports.
 * The SVG and pointer hit tests share one path in CSS pixels. */
export function cameraPath(camera: PerspectiveCamera, width: number, height: number) {
  camera.updateMatrixWorld();
  const m = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse).elements;
  const unit = (v:number) => Math.round(v*100)/100;
  return (shape:DisplayProfile) => {
    let d = '';
    for (const path of shape.paths) {
      let command='M';
      for (const [x,y,z] of path) {
        const w=m[3]*x+m[7]*y+m[11]*z+m[15];
        if (w<=0) return '';
        const u=(m[0]*x+m[4]*y+m[8]*z+m[12])/w;
        const v=(m[1]*x+m[5]*y+m[9]*z+m[13])/w;
        d+=command+unit((1+u)*width/2)+' '+unit((1-v)*height/2);
        command='L';
      }
      if(shape.closed) d+='Z';
    }
    return d;
  };
}
