import type { CadViewportPick } from '../../contracts/render';
import type { ViewportMeshRecord } from './ViewportMeshLayer';
import { strokeGeometry, strokeMaterial } from './ViewportStroke';

type Three = typeof import('three');

/** Constant CSS-pixel width on the chosen edge at all zoom levels. */
export function edgeAccents(THREE: Three, group: import('three').Group, records: ViewportMeshRecord[]) {
  const size = new THREE.Vector2(1,1);
  function stroke(color: number, width: number, order: number) {
    const material = strokeMaterial(THREE, size, color, width);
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
      const positions: number[] = [];
      for (const s of chain) {
        positions.push(p.getX(s), p.getY(s), p.getZ(s), p.getX(s + 1), p.getY(s + 1), p.getZ(s + 1));
      }
      mesh.geometry.dispose();
      mesh.geometry = hidden.geometry = strokeGeometry(THREE, positions);
    }
    return { update, dispose() { mesh.geometry.dispose(); hidden.material.dispose(); material.dispose(); } };
  }
  const hover = stroke(0x22b9ed, 3, 18), active = stroke(0x0072e0, 5, 19);
  return { size, hover: hover.update, select: active.update, dispose() { hover.dispose(); active.dispose(); } };
}
