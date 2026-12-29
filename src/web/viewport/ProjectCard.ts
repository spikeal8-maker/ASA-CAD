import type { Camera, Scene, WebGLRenderer } from 'three';
import type {ViewportMeshRecord} from './ViewportMeshLayer';
import {renderPartCard} from './PartCardRender';
import {meshSource} from '../fusion/FusionMeshExport';

// A card borrows the live GPU context and committed mesh buffers. Nothing
// on the editor canvas (including preview and selection layers) is copied.
const snapshots=new WeakMap<HTMLCanvasElement,()=>string|undefined>();
export const imageScenes=new WeakMap<HTMLCanvasElement,{three:typeof import('three');scene:Scene;render:()=>void}>();

export function frameRenderer(
  renderer: WebGLRenderer, scene: Scene, camera: Camera, three: typeof import('three'),
  project: ((width: number, height: number) => void) | undefined | null, records:ViewportMeshRecord[],
) {
  const size=new three.Vector2();
  if(records.length)snapshots.set(renderer.domElement,()=>{
    const source=meshSource();
    if(source)return renderPartCard(three,renderer,records,source);
  });
  const render=() => {
    renderer.render(scene,camera);
    if (project) {
      renderer.getSize(size);
      project(size.x, size.y);
    }
  };
  imageScenes.set(renderer.domElement,{three,scene,render});
  return render;
}

/** Project Core accepts PNG and WebP. A suspended canvas must never block a save. */
export function captureProjectCard(): string | undefined {
  const source = document.querySelector<HTMLCanvasElement>(
    '.cad-app[data-recompute-status="clean"] .cad-viewport-canvas',
  );
  if (!source || source.width < 16 || source.height < 16) return;
  return snapshots.get(source)?.();
}
