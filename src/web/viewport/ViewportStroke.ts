import type * as THREE from 'three';

type Three = typeof import('three');

/** Screen-space stroke width in CSS pixels. Update size when the viewport changes. */
export function strokeMaterial(three: Three, size: THREE.Vector2, color: number, width: number): THREE.ShaderMaterial {
  return new three.ShaderMaterial({
    uniforms: { size: { value: size }, ink: { value: new three.Color(color) }, width: { value: width } },
    transparent: true, side: three.DoubleSide, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
    vertexShader: `
      attribute vec3 other;
      attribute float side;
      uniform vec2 size;
      uniform float width;
      varying float vertical;
      void main(){
        vec4 a = projectionMatrix * modelViewMatrix * vec4(position,1.);
        vec4 b = projectionMatrix * modelViewMatrix * vec4(other,1.);
        vec2 dir = (b.xy/b.w-a.xy/a.w) * size;
        vertical = step(abs(dir.x), abs(dir.y));
        vec2 normal = vec2(-dir.y,dir.x) / max(length(dir),0.00001);
        a.xy += normal * side * width * a.w / size;
        gl_Position = a;
      }`,
    fragmentShader: `
      uniform vec3 ink;
      varying float vertical;
      void main(){
        gl_FragColor = vec4(ink,1.);
        #include <colorspace_fragment>
      }`,
  });
}

const corners = [0, 1, 2, 2, 1, 3];

/** Independent XYZ start/end pairs. Each expands into two triangles for the vertex shader. */
export function strokeGeometry(three: Three, positions: readonly number[]): THREE.BufferGeometry {
  const count = Math.floor(positions.length / 6) * 6;
  const xyz = new three.Float32BufferAttribute(count * 3, 3);
  const other = new three.Float32BufferAttribute(count * 3, 3);
  const side = new three.Float32BufferAttribute(count, 1);
  let vertex = 0;
  for (let s = 0; s < count; s += 6) {
    for (const n of corners) {
      const a = n < 2 ? s : s + 3, b = n < 2 ? s + 3 : s;
      xyz.setXYZ(vertex, positions[a], positions[a + 1], positions[a + 2]);
      other.setXYZ(vertex, positions[b], positions[b + 1], positions[b + 2]);
      side.setX(vertex, n === 1 || n === 2 ? 1 : -1);
      vertex++;
    }
  }
  return new three.BufferGeometry()
    .setAttribute('position', xyz)
    .setAttribute('other', other)
    .setAttribute('side', side);
}
