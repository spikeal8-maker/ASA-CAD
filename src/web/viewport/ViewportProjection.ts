import {rememberCamera} from './FaceProjection';
import type { PerspectiveCamera, Vector3 } from 'three';
import type { CadPlaneName } from '../../contracts/commands';
import { originPlaneFrame } from '../../contracts/sketchWorkplane';
import type { ViewportCameraPose } from './ViewportCameraController';
import { DEFAULT_SKETCH_VIEWPORT_STATE } from './SketchViewportGeometry';

export type StoredViewportPose = ViewportCameraPose & {fromFusion?: boolean};

export function storeViewportPose(host: HTMLElement, camera: PerspectiveCamera, target: Vector3,
  changes: number, fusion = false): StoredViewportPose {
  rememberCamera(host,camera);
  const format = (v: readonly number[]) => v.map(n => n.toFixed(6)).join(',');
  const pose = { fromFusion: fusion, position: camera.position.toArray(), target: target.toArray(), up: camera.up.toArray() };
  host.dataset.cameraPosition = format(pose.position);
  host.dataset.cameraTarget = format(pose.target);
  host.dataset.cameraUp = format(pose.up);
  host.dataset.viewChangeCount = String(changes);
  // Orthographic wheel zoom changes the frustum, not the camera position.
  // Store the equivalent perspective distance for the shared model view.
  if (fusion && 'projectionMode' in camera && camera.projectionMode === 'orthographic' && 'top' in camera) {
    const distance = Number(camera.top) / camera.zoom / Math.tan(camera.fov * Math.PI / 360);
    if (Number.isFinite(distance) && distance > 0)
      pose.position = camera.position.clone().sub(target).setLength(distance).add(target).toArray();
  }
  return pose;
}

/**
 * Project the existing, centred read-only SVG with the same perspective camera
 * that rendered the reference planes. Keep its local units and entity IDs.
 * Nothing here registers an input plane or changes the camera or the document.
 */
export function createPlaneProjection(host: HTMLElement, camera: PerspectiveCamera, target: Vector3, plane: CadPlaneName) {
  const { u, v, normal, origin } = originPlaneFrame(plane);
  // SVG y increases downward. The solver and the workplane use positive y up.
  const basis = camera.matrixWorld.clone().set(
    u[0], -v[0], normal[0], origin[0],
    u[1], -v[1], normal[1], origin[1],
    u[2], -v[2], normal[2], origin[2],
    0, 0, 0, 1,
  );
  const clip = basis.clone();
  return (width: number, height: number) => {
    const m = clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(basis).elements;
    // Size the SVG at the target's pixel density for legible constant-width strokes.
    const distance = camera.position.distanceTo(target);
    const scale = height * camera.projectionMatrix.elements[5] / (2 * distance);
    const { style } = host;
    if (!(scale > 0) || !Number.isFinite(scale) || !m.every(Number.isFinite)) {
      style.removeProperty('--plane-visible');
      return;
    }
    // Clip -> CSS pixels with homogeneous division left to the compositor.
    // The local z coordinate is always zero. Keep the third column invertible.
    const column = (i: number, unit: number) => [
      (m[i] + m[i+3]) * width * unit / 2,
      (m[i+3] - m[i+1]) * height * unit / 2,
      0, m[i+3] * unit,
    ];
    const matrix = [...column(0, 1 / scale), ...column(4, 1 / scale), 0, 0, 1, 0, ...column(12, 1)];
    style.setProperty('--plane-size', DEFAULT_SKETCH_VIEWPORT_STATE.span * scale + 'px');
    style.setProperty('--plane-projection', 'matrix3d(' + matrix.join(',') + ')');
    style.setProperty('--plane-visible', 'visible');
  };
}
