import type { ViewportReferenceLayer } from '../viewport/ViewportReferenceLayer';

/** Fixed 200 mm XY mat. Never contributes to the B-Rep, picking or project bounds. */
export function workplane(THREE: typeof import('three')): ViewportReferenceLayer {
  const group = new THREE.Group();
  const base = new THREE.Mesh(new THREE.PlaneGeometry(200, 200),
    new THREE.MeshBasicMaterial({ color: 0xe7f7ff, side: THREE.DoubleSide, transparent: true, opacity: .8, depthWrite: false }));
  base.position.z = -.04;
  group.add(base);
  const fine = new THREE.GridHelper(200, 200, 0x78bddd, 0xbadff1);
  const major = new THREE.GridHelper(200, 20, 0x2698c4, 0x69b3d4);
  for (const grid of [fine, major]) {
    grid.rotation.x = Math.PI / 2;
    grid.position.z = grid === fine ? -.02 : -.01;
    grid.material.transparent = true;
    grid.material.opacity = grid === fine ? .5 : .85;
    grid.material.depthWrite = false;
    grid.renderOrder = grid === fine ? 1 : 2;
    group.add(grid);
  }
  return {
    group, hits: () => [], refresh: () => {},
    dispose() {
      for (const layer of [base, fine, major]) {
        layer.geometry.dispose();
        layer.material.dispose();
      }
    },
  };
}
