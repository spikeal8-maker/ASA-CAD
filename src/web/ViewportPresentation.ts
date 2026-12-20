import { VIEWPORT_VISUAL_TOKENS } from './viewportTokens';
import type { PerspectiveCamera, Vector3, WebGLRenderer } from 'three';
import type { CadRenderBounds } from '../contracts/render';
import type { CadViewportViewName, ViewportCameraPose } from './viewport/ViewportCameraController';
import type { StoredViewportPose } from './viewport/ViewportProjection';
import type { CadEditorMode } from '../browser/editorModes';
import { createViewportReferenceLayer } from './viewport/ViewportReferenceLayer';
import { createFusionRendererClass } from './fusion/fusionRenderBridge';

/** This renderer owns its canvas. Do not retain GPU contexts until browser GC. */
export function disposeViewport(renderer: WebGLRenderer) {
  renderer.dispose();
  renderer.forceContextLoss();
  renderer.domElement.remove();
}

/** Select presentation adapters; the viewport, render model and geometry runtime remain shared. */
export async function loadViewportPresentation(mode: CadEditorMode) {
  if (mode === 'fusion') {
    const [three, camera, controls, reference] = await Promise.all([
      import('three'), import('./fusion/ProjectionCamera'),
      import('./fusion/LiveOrbitControls'), import('./fusion/LiveReferenceLayer'),
    ]);
    return [{
      ...three,
      PerspectiveCamera: camera.FusionProjectionCamera,
      WebGLRenderer: createFusionRendererClass(three),
    }, controls, reference.createViewportReferenceLayer] as const;
  }
  const [three, controls] = await Promise.all([import('three'), import('three/examples/jsm/controls/OrbitControls.js')]);
  if (mode === 'vassalite') {
    const { workplane } = await import('./vassalite/Workplane');
    const { FusionProjectionCamera }=await import('./fusion/ProjectionCamera');
    return [{...three,PerspectiveCamera:FusionProjectionCamera}, controls, workplane] as const;
  }
  return [three, controls, createViewportReferenceLayer] as const;
}

export function viewportFrame(three: typeof import('three'), camera: PerspectiveCamera, bounds: CadRenderBounds) {
  const { minX, minY, minZ, maxX, maxY, maxZ } = bounds;
  const center = new three.Vector3((minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2);
  const diagonal = Math.max(Math.hypot(maxX - minX, maxY - minY, maxZ - minZ), 10);
  camera.near = Math.max(diagonal / 1000, 0.01);
  camera.far = diagonal * 100;
  return { center, diagonal };
}

/** Restore the requested distance before OrbitControls can clamp it against the
 * new model. A workplane can be much larger than the geometry it holds. */
export function restoreCamera(
  camera:PerspectiveCamera, controls:{ target:Vector3; maxDistance:number; minDistance:number },
  pose:StoredViewportPose, mode?:CadEditorMode,
){
  // Fusion already keeps the exact frustum of its own scene on a rebuild.
  if (mode === 'fusion' && !pose.fromFusion) camera.userData.restoredPose = true;
  camera.position.set(...pose.position);
  controls.target.set(...pose.target);
  camera.up.set(...pose.up);
  if(mode==='vassalite'){
    const distance=camera.position.distanceTo(controls.target);
    // Keep F on a small selection when a distant part expands the scene bounds.
    if(distance>0)controls.minDistance=Math.min(controls.minDistance,distance*.1);
    controls.maxDistance=Math.max(controls.maxDistance,distance);
    camera.far=Math.max(camera.far,2*distance);
  }
}

type ProjectionScaleCamera = PerspectiveCamera & { fitScale?(distance: number): void };

/** Apply shared view commands to the concrete presentation camera without changing CAD state. */
export function applyViewportCameraPose(
  camera: ProjectionScaleCamera,
  controls: { target: Vector3; update(): unknown },
  view: CadViewportViewName,
  pose: ViewportCameraPose, mode?: CadEditorMode,
): void {
  if(mode==='vassalite'&&camera.userData.workplaneView?.(view))return;
  camera.position.set(...pose.position);
  if (mode === 'vassalite' && view === 'isometric') camera.position.y = 2 * pose.target[1] - camera.position.y;
  controls.target.set(...pose.target);
  camera.up.set(...pose.up);
  if (view === 'fit') camera.fitScale?.(camera.position.distanceTo(controls.target));
  camera.lookAt(controls.target);
  controls.update();
}

export type SceneTool = (
  three: typeof import('three'), scene: import('three').Scene, camera: PerspectiveCamera,
  canvas: HTMLCanvasElement, records: import('./viewport/ViewportMeshLayer').ViewportMeshRecord[], render: () => void,
  controls: { target: Vector3; update(): unknown },
) => () => void;

export function viewportMarkers(THREE: typeof import('three'), scene: import('three').Scene, diagonal: number) {
  const hoverMarker = new THREE.Mesh(
    new THREE.SphereGeometry(Math.max(diagonal * 0.007, 0.28), 14, 8),
    new THREE.MeshBasicMaterial({
      color: VIEWPORT_VISUAL_TOKENS.markerPreselection,
      depthTest: false,
    }),
  );
  hoverMarker.visible = false;
  hoverMarker.renderOrder = 19;
  scene.add(hoverMarker);

  const selectedMarker = new THREE.Mesh(
    new THREE.SphereGeometry(Math.max(diagonal * 0.009, 0.35), 16, 10),
    new THREE.MeshBasicMaterial({
      color: VIEWPORT_VISUAL_TOKENS.markerSelection,
      depthTest: false,
    }),
  );
  selectedMarker.visible = false;
  selectedMarker.renderOrder = 20;
  scene.add(selectedMarker);

  return { hoverMarker, selectedMarker };
}

/** Fit the mat on narrow screens, and allow more space for a single editable body. */
export function viewportSpan(mode:CadEditorMode,span:number,count:number){
  if(mode!=='vassalite')return span;
  return span*(count>1?.94:count?1.5:1.38);
}
