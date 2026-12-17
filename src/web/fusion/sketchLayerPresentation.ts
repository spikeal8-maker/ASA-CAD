import type { CSSProperties } from 'react';
import type { SketchDisplayFrame } from '../viewport/SketchViewportGeometry';
import { useSketchCameraPresentationValue } from './useSketchCameraPresentation';

export const sketchLayerStyle: CSSProperties = {
  position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none',
};

/** A05: ready actual-camera presentation, or null to keep the legacy frame basis. */
export function useCameraPresentation() {
  const presentation = useSketchCameraPresentationValue();
  return presentation.mode === 'camera' && presentation.ready ? presentation : null;
}

/** Shared SVG viewport basis for grid and annotation layers. */
export function sketchSvgBasis(frame: SketchDisplayFrame, camera: { width: number; height: number } | null) {
  return {
    viewBox: camera ? `0 0 ${camera.width} ${camera.height}` : frame.viewBox,
    preserveAspectRatio: (camera ? 'none' : 'xMidYMid meet') as 'none' | 'xMidYMid meet',
  };
}
