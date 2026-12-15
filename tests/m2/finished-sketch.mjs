import assert from 'node:assert/strict';
import * as THREE from '../../vendor/toubkal/node_modules/three/build/three.module.js';
import { runView } from './shell-selectors.mjs';

export async function assertFinishedScene(page, support = 'XY') {
  const stage = page.locator('[data-sketch-context="read-only"]');
  const viewport = stage.locator('[data-scene-revision="reference"]');
  const canvas = viewport.locator('canvas');
  await canvas.waitFor({ timeout: 15_000 });
  assert.equal(await stage.getAttribute('data-sketch-support'), support);
  assert.deepEqual((await viewport.getAttribute('data-reference-planes')).split(',').sort(), ['XY', 'XZ', 'YZ']);
  assert.equal(await stage.locator('.stage-grid').count(), 0);
  assert.equal(await stage.locator('.cad-sketch-interaction').count(), 0);
  const scene = await stage.boundingBox(), box = await canvas.boundingBox();
  assert.ok(scene?.width > 250 && scene?.height > 180 && box?.width > 250 && box?.height > 180);
  assert.equal(await page.locator('canvas.cad-viewport-canvas').count(), 1);
  assert.equal(await viewport.getAttribute('data-bounds'), '');
}

// Compare screen-space bounds of real SVG edges with independent projections
// from the viewport pose. A screen-fixed drawing would pass a line-count test.
export async function checkFinishedRectangle(page, support = 'XY') {
  await assertFinishedScene(page, support);
  const viewport = page.getByTestId('cad-viewport');
  const canvas = viewport.locator('canvas');
  const overlay = page.getByTestId('cad-sketch-overlay');
  const edges = overlay.locator('line[data-sketch-entity-id]');
  await overlay.locator('line').first().waitFor({ state: 'attached' });
  assert.equal(await edges.count(), 4);
  async function checkPose() {
    const box = await canvas.boundingBox();
    const [eye, target, up] = await viewport.evaluate(el =>
      ['cameraPosition', 'cameraTarget', 'cameraUp'].map(key => el.dataset[key].split(',').map(Number)));
    const camera = new THREE.PerspectiveCamera(34, box.width / box.height, 0.1, 100000);
    camera.position.set(...eye);
    camera.up.set(...up);
    camera.lookAt(...target);
    camera.updateMatrixWorld(true);
    function project(x, y, z) {
      const p = new THREE.Vector3(x, y, z).project(camera);
      return [box.x + (1 + p.x) * box.width / 2, box.y + (1 - p.y) * box.height / 2];
    }
    const lines = await edges.evaluateAll(nodes => nodes.map(line => {
      const { left, top, right, bottom } = line.getBoundingClientRect();
      return { bounds: [left, top, right, bottom], points: ['x1','y1','x2','y2'].map(k => Number(line.getAttribute(k))) };
    }));
    const onPlane = (x, y) => support === 'XY' ? project(x, -y, 0)
      : support === 'XZ' ? project(x, 0, -y) : project(0, x, -y);
    for (const { bounds, points: [x, y, u, v] } of lines) {
      const [a, b] = onPlane(x, y), [c, d] = onPlane(u, v);
      const expected = [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)];
      assert.ok(bounds.every((p, i) => Math.abs(p - expected[i]) < 1.5),
        'edge screen bounds ' + bounds + ' vs camera ' + expected);
    }
    return { eye, project, box };
  }
  const initial = await checkPose();
  if (support !== 'XY') {
    console.log('  ✓ finished rectangle projected onto ' + support);
    return;
  }
  const [x, y] = initial.project(30, 0, 30);
  const { box } = initial;
  async function checkSelection(value) {
    await page.locator('[data-testid="part-model-stage"][data-selected-base-plane="' + value + '"]').waitFor();
    assert.equal(await viewport.getAttribute('data-selected-plane'), value);
    const tree = page.locator('[data-tree-node="plane-xz"]');
    if (await tree.count()) {
      const pressed = await tree.evaluate(el => el.getAttribute('aria-pressed') ?? el.getAttribute('aria-selected'));
      assert.equal(pressed, String(value === 'XZ'));
    }
  }
  await page.mouse.click(x, y);
  await checkSelection('XZ');
  await page.mouse.click(box.x + box.width * .86, box.y + box.height * .76);
  await checkSelection('');
  await page.mouse.click(x, y);
  await checkSelection('XZ');
  await page.locator('.cad-app').focus();
  await page.keyboard.press('Escape');
  await checkSelection('');
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(cx + 100, cy + 40, { steps: 6 });
  await page.mouse.up({ button: 'right' });
  const moved = await checkPose();
  assert.notDeepEqual(moved.eye, initial.eye);
  await runView(page, 'view.top');
  await page.locator('[data-view-name="top"]').waitFor();
  await checkPose();
  await runView(page, 'view.iso');
  await page.locator('[data-view-name="isometric"]').waitFor();
  await checkPose();
  console.log('  ✓ finished sketch stays on its workplane through plane pick, orbit, top and isometric views');
}
