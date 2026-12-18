import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import * as THREE from '../../vendor/toubkal/node_modules/three/build/three.module.js';
import { assertNoPageErrors, createFusionPart, launchFusionBrowser } from './FusionBrowserHarness.mjs';
import { home, makeXYRectangleSketch, runExtrudeCase } from './fusion-solid-flow-support.mjs';
import { waitMetric } from './FusionMeasureHarness.mjs';

const outDir = process.env.ASA_FUSION_MEASURE_EDGE_AREA_DIR ?? path.join(os.tmpdir(), 'opencode', 'fusion-measure-edge-area');
const B = { minX: -30, minY: -20, minZ: 0, maxX: 30, maxY: 20, maxZ: 10 };
const vec = (text) => text.split(',').map(Number);

async function shot(page, name, [w, h]) {
  assert.deepEqual(await page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]), [w, h, 2], `viewport ${name}`);
  await page.screenshot({ path: path.join(outDir, name) });
}

async function tapWorld(page, world) {
  const viewport = page.locator('[data-testid="cad-viewport"]');
  const box = await viewport.locator('canvas').boundingBox();
  assert.ok(box && box.width > 0 && box.height > 0, 'viewport canvas has bounds');
  const state = await viewport.evaluate((node) => ({
    position: node.getAttribute('data-camera-position'), target: node.getAttribute('data-camera-target'), up: node.getAttribute('data-camera-up'),
  }));
  const bounds = vec(await viewport.getAttribute('data-bounds'));
  const diagonal = Math.max(Math.hypot(bounds[3] - bounds[0], bounds[4] - bounds[1], bounds[5] - bounds[2]), 10);
  const camera = new THREE.PerspectiveCamera(34, box.width / box.height, Math.max(diagonal / 1000, 0.01), diagonal * 100);
  camera.position.set(...vec(state.position));
  camera.up.set(...vec(state.up));
  camera.lookAt(new THREE.Vector3(...vec(state.target)));
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  const ndc = new THREE.Vector3(...world).project(camera);
  assert.ok(Math.abs(ndc.x) < 1 && Math.abs(ndc.y) < 1, 'world point outside viewport');
  const x = box.x + (ndc.x + 1) * box.width / 2;
  const y = box.y + (1 - ndc.y) * box.height / 2;
  assert.equal(await page.evaluate(({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest?.('canvas')), { x, y }), true, 'world point covered by UI');
  await page.touchscreen.tap(x, y);
}

async function flow(browser, [w, h]) {
  const label = `${w}x${h}`;
  const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const panel = page.locator('[data-testid="fusion-measure-panel"]');
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  const inView = async (vw, vh) => {
    const box = await panel.boundingBox();
    assert.ok(box && box.x >= -0.5 && box.y >= -0.5 && box.x + box.width <= vw + 0.5 && box.y + box.height <= vh + 0.5, `${label}: panel out of viewport`);
  };
  try {
    await page.goto(home, { waitUntil: 'networkidle' });
    const projectId = await createFusionPart(page, `Measure ${label}`);
    await makeXYRectangleSketch(page, 60, 40);
    await runExtrudeCase(page, projectId, {
      direction: 'forward', reverse: false, symmetric: false, bounds: B, boundsText: '-30,-20,0,30,20,10', label,
    });
    const edgeButton = page.locator('.live-top [data-native-command="MeasureEdgeLengthCommand"]');
    const areaButton = page.locator('.live-top [data-native-command="MeasureFaceAreaCommand"]');
    assert.equal(await edgeButton.isEnabled(), true);
    assert.equal(await areaButton.isEnabled(), true);
    await edgeButton.scrollIntoViewIfNeeded();
    await edgeButton.tap();
    await panel.waitFor();
    await page.locator('[data-testid="cad-viewport"][data-selection-mode="edge"]').waitFor();
    assert.equal(await panel.getAttribute('data-measure-mode'), 'edge');
    assert.equal(await panel.locator('[data-measure-prompt="edge"]').textContent(), 'Выберите ребро модели для измерения');
    assert.equal(await page.locator('.live-search').evaluate((node) => getComputedStyle(node).fontSize), '16px');
    assert.equal(await panel.locator('[data-measure-prompt="edge"]').evaluate((node) => getComputedStyle(node).fontSize), '16px');
    assert.equal(await overflow(), 0);
    await inView(w, h);
    const targets = await page.evaluate(() => [
      '.live-top [data-native-command="MeasureEdgeLengthCommand"]', '.live-measure-close', '.live-measure-done',
    ].map((selector) => {
      const node = document.querySelector(selector);
      if (!node) return null;
      const rect = node.getBoundingClientRect();
      return { selector, w: rect.width, h: rect.height };
    }));
    for (const target of targets) {
      assert.ok(target && target.w >= 43.99 && target.h >= 43.99, `${label}: touch target ${target?.selector} ${target?.w}x${target?.h}`);
    }
    await tapWorld(page, [0, 20, 10]);
    await waitMetric(page, 'solid-edge-length', 60);
    const edgeRow = panel.locator('[data-measure="solid-edge-length"]');
    assert.match(await edgeRow.textContent(), /Длина ребра.*60 мм/s);
    assert.equal(await edgeRow.evaluate((node) => getComputedStyle(node).fontSize), '16px');
    const edgeBox = await edgeRow.boundingBox();
    assert.ok(edgeBox && edgeBox.height >= 43.99 && edgeBox.width >= 43.99, `${label}: edge row target`);
    assert.equal(await overflow(), 0);
    await inView(w, h);
    await shot(page, `mobile-${label}-edge.png`, [w, h]);
    await page.locator('.live-measure-done').tap();
    await panel.waitFor({ state: 'detached' });
    assert.equal(await page.locator('.live-workarea').getAttribute('data-active-command'), '');
    assert.equal(await page.locator('[data-testid="cad-viewport"]').getAttribute('data-selection-mode'), 'none');

    await areaButton.scrollIntoViewIfNeeded();
    await areaButton.tap();
    await panel.waitFor();
    await page.locator('[data-testid="cad-viewport"][data-selection-mode="face"]').waitFor();
    assert.equal(await panel.getAttribute('data-measure-mode'), 'face');
    assert.equal(await panel.locator('[data-measure-prompt="face"]').textContent(), 'Выберите грань модели для измерения');
    await tapWorld(page, [0, 0, 10]);
    await waitMetric(page, 'solid-face-area', 2400);
    const faceRow = panel.locator('[data-measure="solid-face-area"]');
    assert.match(await faceRow.textContent(), /Площадь.*2400 мм²/s);
    assert.equal(await faceRow.evaluate((node) => getComputedStyle(node).fontSize), '16px');
    const faceBox = await faceRow.boundingBox();
    assert.ok(faceBox && faceBox.height >= 43.99 && faceBox.width >= 43.99, `${label}: face row target`);
    assert.equal(await overflow(), 0);
    await inView(w, h);
    await shot(page, `mobile-${label}-face.png`, [w, h]);

    await page.setViewportSize({ width: h, height: w });
    await page.waitForTimeout(500);
    assert.deepEqual(await page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]), [h, w, 2], `${label}: rotated viewport`);
    assert.equal(await panel.getAttribute('data-measure-mode'), 'face', `${label}: orientation keeps mode`);
    assert.equal(await faceRow.getAttribute('data-value'), '2400', `${label}: orientation keeps result`);
    assert.match(await faceRow.textContent(), /2400 мм²/);
    assert.equal(await overflow(), 0, `${label}: overflow rotated`);
    await inView(h, w);
    await shot(page, `mobile-${label}-landscape.png`, [h, w]);
    assertNoPageErrors(errors, `Fusion Measure edge area ${label}`);
  } finally {
    await context.close().catch(() => {});
  }
}

await mkdir(outDir, { recursive: true });
const browser = await launchFusionBrowser();
try {
  for (const size of [[390, 844], [768, 1024]]) await flow(browser, size);
  console.log('Fusion Measure edge/area mobile browser PASS');
} finally {
  await browser.close();
}
