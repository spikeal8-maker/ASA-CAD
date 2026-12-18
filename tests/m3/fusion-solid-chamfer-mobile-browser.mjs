import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import * as THREE from '../../vendor/toubkal/node_modules/three/build/three.module.js';
import { assertNoPageErrors, createFusionPart, launchFusionBrowser, saveFusionDocument } from './FusionBrowserHarness.mjs';
import { assertMeasure, home, makeXYRectangleSketch, near, runExtrudeCase, waitReady } from './fusion-solid-flow-support.mjs';

const outDir = process.env.ASA_FUSION_CHAMFER_DIR ?? path.join(os.tmpdir(), 'opencode', 'fusion-chamfer');
const B = { minX: -30, minY: -20, minZ: 0, maxX: 30, maxY: 20, maxZ: 10 };
const worldEdge = [0, 20, 10];
const vec = (text) => text.split(',').map(Number);

async function shot(page, name, [w, h]) {
  assert.deepEqual(await page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]), [w, h, 2], `viewport ${name}`);
  await page.screenshot({ path: path.join(outDir, name) });
}

async function tapWorld(page, world) {
  const viewport = page.locator('[data-testid="cad-viewport"]');
  const canvas = viewport.locator('canvas');
  const box = await canvas.boundingBox();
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
  assert.ok(Math.abs(ndc.x) < 1 && Math.abs(ndc.y) < 1, 'edge point outside viewport');
  const x = box.x + (ndc.x + 1) * box.width / 2;
  const y = box.y + (1 - ndc.y) * box.height / 2;
  assert.equal(await page.evaluate(({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest?.('canvas')), { x, y }), true, 'edge point covered by UI');
  await page.touchscreen.tap(x, y);
}

async function flow(browser, [w, h]) {
  const label = `${w}x${h}`;
  const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    await page.goto(home, { waitUntil: 'networkidle' });
    const projectId = await createFusionPart(page, `Chamfer ${label}`);
    await makeXYRectangleSketch(page, 60, 40);
    await runExtrudeCase(page, projectId, {
      direction: 'forward', reverse: false, symmetric: false, bounds: B, boundsText: '-30,-20,0,30,20,10', label,
    });
    const button = page.locator('.live-top [data-native-command="FusionChamferCommand"]');
    assert.equal(await button.isEnabled(), true, `${label}: Chamfer must be enabled after plain extrude`);
    await button.scrollIntoViewIfNeeded();
    await button.tap();
    const panel = page.locator('.live-parameters[data-command="part.chamfer"]');
    await panel.waitFor();
    await page.locator('[data-testid="cad-viewport"][data-selection-mode="edge"]').waitFor();
    const panelBox = await panel.boundingBox();
    assert.ok(panelBox && panelBox.x >= -0.5 && panelBox.x + panelBox.width <= w + 0.5 && panelBox.y >= -0.5 && panelBox.y + panelBox.height <= h + 0.5, `${label}: parameter panel out of viewport`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, `${label}: horizontal overflow`);
    const used = await page.evaluate(() => [
      '.live-top [data-native-command="FusionChamferCommand"]',
      '.live-parameters[data-command="part.chamfer"] input',
      '.live-parameters[data-command="part.chamfer"] .live-commit',
      '.live-quickbuttons [data-command-id="system.save"]',
    ].map((selector) => {
      const node = document.querySelector(selector);
      if (!node) return null;
      const rect = node.getBoundingClientRect();
      return { selector, w: rect.width, h: rect.height, font: getComputedStyle(node).fontSize };
    }));
    for (const target of used) {
      assert.ok(target && target.w >= 43.99 && target.h >= 43.99, `${label}: touch target ${target?.selector} ${target?.w}x${target?.h}`);
    }
    assert.equal(used[1].font, '16px', `${label}: distance input must use 16px font`);
    await tapWorld(page, worldEdge);
    await page.locator('.cad-app[data-selected-kind="edge"]').waitFor();
    const selectedPoint = (await page.locator('.cad-app').getAttribute('data-selected-point')).split(',').map(Number);
    await shot(page, `mobile-${label}-edge.png`, [w, h]);
    const input = panel.getByRole('spinbutton', { name: 'Расстояние', exact: true });
    await input.fill('2');
    await panel.locator('.live-commit').tap();
    await panel.waitFor({ state: 'detached' });
    await waitReady(page, 2);
    await page.locator('.cad-app[data-feature-count="2"][data-runtime-status="ready"][data-recompute-status="clean"]').waitFor({ timeout: 120_000 });
    assert.equal(await page.locator('.live-workarea').getAttribute('data-active-command'), '', `${label}: command must finish`);
    const doc = (await saveFusionDocument(page, projectId)).document;
    assert.deepEqual(doc.features.map((item) => item.type), ['extrude', 'chamfer'], `${label}: saved feature types`);
    assert.equal(doc.features[1].name, 'Фаска 1');
    assert.equal(doc.features[1].parameters.distance, 2);
    assert.equal(doc.features[1].inputReferences.length, 1);
    assert.equal(doc.stableReferences.length, 1);
    const ref = doc.stableReferences[0];
    assert.equal(ref.semanticRole, 'chamfer-edge');
    assert.equal(ref.locator.kind, 'edge');
    assert.equal(ref.id, doc.features[1].inputReferences[0]);
    ref.locator.mid.forEach((value, index) => near(value, selectedPoint[index], `chamfer mid[${index}]`, 0.25));
    assertMeasure(doc, { volume: 24000 - 120, bounds: B, featureCount: 2, stableReferenceCount: 1 }, label);
    assert.equal(await page.locator('[data-testid="cad-viewport"]').getAttribute('data-bounds'), '-30,-20,0,30,20,10');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, `${label}: overflow after commit`);
    await shot(page, `mobile-${label}-done.png`, [w, h]);
    assertNoPageErrors(errors, `Fusion chamfer ${label}`);
  } finally {
    await context.close().catch(() => {});
  }
}

await mkdir(outDir, { recursive: true });
const browser = await launchFusionBrowser();
try {
  for (const size of [[390, 844], [768, 1024]]) await flow(browser, size);
  console.log('Fusion chamfer mobile PASS');
} finally {
  await browser.close();
}
