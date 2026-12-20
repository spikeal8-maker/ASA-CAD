import type { Camera, Scene, WebGLRenderer } from 'three';

/**
 * Fusion presentation layers animate visibility from module stores (plane
 * picking gate, display settings) outside React's props. The shared viewport
 * renders on demand, so those store changes must request one redraw without
 * editing the frozen viewport renderer. Only the Fusion presentation wraps
 * WebGLRenderer; KOMPAS/Vassalite keep the plain Three renderer.
 */
interface ActiveFrame {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: Camera;
}

let active: ActiveFrame | null = null;
let frameRequest = 0;

export function createFusionRendererClass(three: typeof import('three')) {
  return class FusionRedrawWebGLRenderer extends three.WebGLRenderer {
    constructor(parameters?: ConstructorParameters<typeof three.WebGLRenderer>[0]) {
      super(parameters);
      // Three assigns render/dispose as own instance methods inside the base
      // constructor, so subclasses must wrap them after super() returns.
      const baseRender = this.render.bind(this);
      this.render = ((scene: Scene, camera: Camera) => {
        // Offscreen project-card passes must never become the interactive scene.
        if (!this.getRenderTarget()) active = { renderer: this, scene, camera };
        baseRender(scene, camera);
      }) as typeof this.render;
      const baseDispose = this.dispose.bind(this);
      this.dispose = (() => {
        if (active?.renderer === this) active = null;
        baseDispose();
      }) as typeof this.dispose;
    }
  };
}

/** Schedule one on-demand render of the latest scene/camera pair. */
export function requestFusionRedraw() {
  if (frameRequest || typeof requestAnimationFrame !== 'function') return;
  frameRequest = requestAnimationFrame(() => {
    frameRequest = 0;
    const frame = active;
    if (!frame || !frame.renderer.domElement.isConnected) return;
    frame.renderer.render(frame.scene, frame.camera);
  });
}

export function cancelFusionRedraw() {
  if (frameRequest && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frameRequest);
  frameRequest = 0;
}
