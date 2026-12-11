import type { Camera, Scene, Vector3 } from 'three';
import { VIEWPORT_VISUAL_TOKENS } from '../viewportTokens';

type ThreeModule = typeof import('three');

export interface ViewportLighting {
  /** Re-aim the key light from the current camera pose; call after the camera moves. */
  sync(camera: Camera, target: Vector3): void;
}

/**
 * Presentation-only lighting rig shared by every surface.
 *
 * A world-fixed key light rotates away from the viewer while orbiting, so
 * camera-facing faces get grazing light and solids read flat. This rig keeps a
 * 3/4 key light offset up-left of the view axis: visible faces keep a graded
 * luminance instead of one flat tone, and the shading follows the orbit.
 */
export function createViewportLighting(THREE: ThreeModule, scene: Scene): ViewportLighting {
  scene.add(new THREE.HemisphereLight(
    VIEWPORT_VISUAL_TOKENS.hemisphereSky,
    VIEWPORT_VISUAL_TOKENS.hemisphereGround,
    1.0,
  ));
  const key = new THREE.DirectionalLight(VIEWPORT_VISUAL_TOKENS.light, 2.1);
  key.position.set(2, -3, 4);
  scene.add(key);
  scene.add(key.target);
  const fill = new THREE.DirectionalLight(VIEWPORT_VISUAL_TOKENS.light, 0.55);
  fill.position.set(-3, 2, 1);
  scene.add(fill);
  const offset = new THREE.Vector3();
  const up = new THREE.Vector3();
  const right = new THREE.Vector3();
  return {
    sync(camera, target) {
      offset.copy(camera.position).sub(target);
      up.copy(camera.up).normalize();
      right.crossVectors(up, offset).normalize();
      key.position.copy(camera.position)
        .addScaledVector(up, offset.length() * 0.45)
        .addScaledVector(right, -offset.length() * 0.25);
      key.target.position.copy(target);
    },
  };
}
