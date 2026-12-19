import type { ViewportReferenceLayer } from '../viewport/ViewportReferenceLayer';

/** Fixed 200 mm XY mat. Never contributes to the B-Rep, picking or project bounds. */
export function workplane(THREE: typeof import('three')): ViewportReferenceLayer {
  const group = new THREE.Group();
  group.name = 'asa-workplane';
  const sheet = document.createElement('canvas');
  sheet.width = sheet.height = 2048;
  const ctx = sheet.getContext('2d')!;
  ctx.scale(10,10);
  ctx.translate(2.4,2.4);
  ctx.fillStyle = '#d6f1fc';
  ctx.fillRect(0,0,200,200);
  ctx.fillStyle = '#2586b5';
  ctx.strokeStyle = '#2586b5';
  ctx.lineWidth = .35;
  ctx.strokeRect(0,0,200,200);
  ctx.font = 'bold 3px sans-serif';
  ctx.fillText('Рабочая плоскость',4,198);
  ctx.font = '2px sans-serif';
  for (let i = 0; i <= 200; i++) {
    const tick = i % 10 === 0 ? 1.5 : i % 5 === 0 ? 1 : .5;
    ctx.fillRect(i,-tick,.2,tick);
    ctx.fillRect(-tick,i,tick,.2);
    if (i % 20 === 0 && i > 0 && i < 200) {
      ctx.fillText(String(i-100),i+.5,2.6);
      ctx.fillText(String(100-i),.7,i-.4);
    }
  }
  const texture = new THREE.CanvasTexture(sheet);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const base = new THREE.Mesh(new THREE.PlaneGeometry(204.8, 204.8),
    new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide, transparent: true, opacity: .8, depthWrite: false }));
  base.position.z = -.04;
  group.add(base);
  const fine = new THREE.GridHelper(200, 200, 0x78bddd, 0x93cde4);
  const major = new THREE.GridHelper(200, 20, 0x2698c4, 0x5da9ce);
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
      texture.dispose();
      for (const layer of [base, fine, major]) {
        layer.geometry.dispose();
        layer.material.dispose();
      }
    },
  };
}
