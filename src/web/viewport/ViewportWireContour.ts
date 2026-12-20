import type { Color } from 'three';

/**
 * A sharp-edge overlay misses the silhouette of a smooth sphere, torus or
 * cylinder. OCC provides surface normals in the existing indexed geometry.
 * The facing value changes sign across a tangent to the view. Its screen
 * derivative keeps the resulting line thin as the camera zooms or rotates.
 */
export function wireContour(THREE: typeof import('three'), color: Color) {
  return new THREE.ShaderMaterial({
    uniforms: { ink: { value: color } },
    side: THREE.DoubleSide,
    depthWrite: false,
    vertexShader: `
      varying float facing;
      void main() {
        vec4 eye = modelViewMatrix * vec4(position, 1.0);
        facing = dot(normalMatrix * normal, -eye.xyz);
        gl_Position = projectionMatrix * eye;
      }`,
    fragmentShader: `
      uniform vec3 ink;
      varying float facing;
      void main() {
        float gradient = fwidth(facing);
        if (gradient < 0.00001 || abs(facing) > 2.0 * gradient) discard;
        gl_FragColor = vec4(ink, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}
