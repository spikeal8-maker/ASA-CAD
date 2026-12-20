import type { CadViewportPick } from '../../contracts/render';
import type { ViewportMeshRecord } from './ViewportMeshLayer';

type Three = typeof import('three');

/** Constant CSS-pixel width on the chosen edge at all zoom levels. */
export function edgeAccents(THREE: Three, group: import('three').Group, records: ViewportMeshRecord[]) {
  const size = new THREE.Vector2(1,1);
  function stroke(color: number, width: number, order: number) {
    const material = new THREE.ShaderMaterial({
      uniforms: { size: { value: size }, ink: { value: new THREE.Color(color) }, width: { value: width } },
      transparent: true, side: THREE.DoubleSide, depthWrite: false,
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
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
    // Dashed continuation only where a solid hides the selected edge.
    const hidden = new THREE.Mesh(mesh.geometry, material.clone());
    hidden.material.uniforms = material.uniforms;
    hidden.material.depthFunc = THREE.GreaterDepth;
    hidden.material.fragmentShader = material.fragmentShader.replace('gl_FragColor =',
      'if (mod(mix(gl_FragCoord.x,gl_FragCoord.y,vertical), 10.) < 4.) discard; gl_FragColor =');
    hidden.frustumCulled = hidden.visible = false;
    hidden.renderOrder = order;
    group.add(mesh,hidden);
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.renderOrder = order;
    let last: readonly number[] | undefined;
    function update(pick?: CadViewportPick | null) {
      const record = pick?.kind === 'edge' && records.find(r => r.source.meshId === pick.meshId);
      const i = pick?.segmentIndex;
      mesh.visible = hidden.visible = false;
      if (!record || i == null) return;
      const p = record.edges.geometry.getAttribute('position');
      if (i < 0 || i + 1 >= p.count) return;
      const chain = record.boundary?.chain(i) ?? [i];
      mesh.visible = hidden.visible = true;
      if (last === chain) return;
      last = chain;
      const xyz: number[] = [], other: number[] = [], side: number[] = [];
      for (const s of chain) {
        for (const n of [0,1,2,2,1,3]) {
          const a = s + (n >> 1), b = s + 1 - (n >> 1);
          xyz.push(p.getX(a), p.getY(a), p.getZ(a));
          other.push(p.getX(b), p.getY(b), p.getZ(b));
          side.push(n === 1 || n === 2 ? 1 : -1);
        }
      }
      mesh.geometry.dispose();
      mesh.geometry = hidden.geometry = new THREE.BufferGeometry();
      mesh.geometry.setAttribute('position', new THREE.Float32BufferAttribute(xyz,3));
      mesh.geometry.setAttribute('other', new THREE.Float32BufferAttribute(other,3));
      mesh.geometry.setAttribute('side', new THREE.Float32BufferAttribute(side,1));
    }
    return { update, dispose() { mesh.geometry.dispose(); hidden.material.dispose(); material.dispose(); } };
  }
  const hover = stroke(0x22b9ed, 3, 18), active = stroke(0x0072e0, 5, 19);
  return { size, hover: hover.update, select: active.update, dispose() { hover.dispose(); active.dispose(); } };
}
