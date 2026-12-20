import type { SceneTool } from '../ViewportPresentation';
import { fitDistance } from './ViewportCameraController';

type Args = Parameters<SceneTool>;

/** Frame the first solid from its actual profile, after the viewport has applied its temporary orientation. */
export function firstProfileFrame(
  three: Args[0], camera: Args[2], canvas: Args[3], render: Args[5], controls: Args[6],
) {
  let box: import('three').Box3 | null = null;
  let profileId: string | null = null;
  let request = 0;
  let last: { position: import('three').Vector3; target: import('three').Vector3; zoom: number } | undefined;
  const fit = () => {
    request = 0;
    if (!box || box.isEmpty() || !canvas.clientWidth || !canvas.clientHeight) return;
    // A resize should respect a manual orbit, zoom or pan during the preview.
    if (last && (last.position.distanceToSquared(camera.position) > 1e-8 ||
      last.target.distanceToSquared(controls.target) > 1e-8 || last.zoom !== camera.zoom)) return;
    const limits = controls as typeof controls & { minDistance: number; maxDistance: number };
    const size = box.getSize(new three.Vector3()).length();
    const distance = fitDistance({
      position: camera.position.toArray(), target: controls.target.toArray(), up: camera.up.toArray(),
      aspect: camera.aspect, fovDegrees: camera.fov, minDistance: limits.minDistance, maxDistance: limits.maxDistance,
    }, Math.max(1, size));
    const offset = camera.position.clone().sub(controls.target).setLength(distance);
    box.getCenter(controls.target);
    camera.position.copy(controls.target).add(offset);
    (camera as typeof camera & { fitScale?(depth: number): void }).fitScale?.(distance);
    camera.lookAt(controls.target);
    controls.update();
    last = { position: camera.position.clone(), target: controls.target.clone(), zoom: camera.zoom };
    render();
  };
  const schedule = () => { if (!request && box) request = requestAnimationFrame(fit); };
  const observer = new ResizeObserver(schedule);
  observer.observe(canvas);
  return {
    capture(group: import('three').Group, id: string | null) {
      if (box && id === profileId) return;
      profileId = id;
      box = new three.Box3().setFromObject(group);
      schedule();
    },
    dispose() {
      observer.disconnect();
      cancelAnimationFrame(request);
      box = null;
    },
  };
}
