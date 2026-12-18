import type { Camera, Scene, Vector3 } from 'three';
import { FusionProjectionCamera } from '../fusion/ProjectionCamera';
import { FUSION_VISUAL_TOKENS, VIEWPORT_VISUAL_TOKENS } from '../viewportTokens';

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
  // loadViewportPresentation substitutes FusionProjectionCamera for the Fusion
  // surface, while CadViewport passes the mode only to the mesh layer. Detect
  // that exact constructor identity (stable under production minification) so
  // the Fusion studio rig stays branch-local and KOMPAS lighting is untouched.
  const fusion = (THREE.PerspectiveCamera as unknown) === FusionProjectionCamera;
  if (fusion) {
    scene.add(new THREE.HemisphereLight(
      FUSION_VISUAL_TOKENS.hemisphereSky,
      FUSION_VISUAL_TOKENS.hemisphereGround,
      FUSION_VISUAL_TOKENS.hemisphereIntensity,
    ));
    const key = new THREE.DirectionalLight(
      FUSION_VISUAL_TOKENS.keyLight,
      FUSION_VISUAL_TOKENS.keyIntensity,
    );
    const fill = new THREE.DirectionalLight(
      FUSION_VISUAL_TOKENS.fillLight,
      FUSION_VISUAL_TOKENS.fillIntensity,
    );
    scene.add(key, key.target, fill, fill.target);
    const offset = new THREE.Vector3();
    const up = new THREE.Vector3();
    const right = new THREE.Vector3();
    return {
      sync(camera, target) {
        offset.copy(camera.position).sub(target);
        up.copy(camera.up).normalize();
        right.crossVectors(up, offset).normalize();
        const distance = offset.length();
        // Both lights stay camera-relative: a soft upper-left key plus a
        // opposite-side fill keep top/front/side faces readable from any orbit.
        key.position.copy(camera.position)
          .addScaledVector(up, distance * 0.5)
          .addScaledVector(right, -distance * 0.35);
        key.target.position.copy(target);
        fill.position.copy(camera.position)
          .addScaledVector(right, distance * 0.55)
          .addScaledVector(up, distance * 0.15);
        fill.target.position.copy(target);
      },
    };
  }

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
