import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  assertNoPageErrors, createFusionPart, launchFusionBrowser, newFusionPage, saveFusionDocument,
} from './FusionBrowserHarness.mjs';
import { clickWorld, home, makeXYRectangleSketch, runExtrudeCase } from './fusion-solid-flow-support.mjs';
import { panel, waitMetric, waitStatus } from './FusionMeasureHarness.mjs';

const shots = process.env.ASA_FUSION_MEASURE_EDGE_AREA_DIR
  ?? path.join(os.tmpdir(), 'opencode', 'fusion-measure-edge-area');
await mkdir(shots, { recursive: true });
const shot = async (page, name) => {
  assert.deepEqual(await page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]), [1920, 1080, 1]);
  await page.screenshot({ path: path.join(shots, name) });
};
const B = { minX: -30, minY: -20, minZ: 0, maxX: 30, maxY: 20, maxZ: 10 };
const browser = await launchFusionBrowser();
try {
  const { page, errors } = await newFusionPage(browser);
  await page.goto(home, { waitUntil: 'networkidle' });
  const id = await createFusionPart(page, 'Measure Edge Area');
  const edgeButton = page.locator('.live-top [data-native-command="MeasureEdgeLengthCommand"]');
  const areaButton = page.locator('.live-top [data-native-command="MeasureFaceAreaCommand"]');
  const active = () => page.locator('.live-workarea').getAttribute('data-active-command');
  const mode = () => page.locator('[data-testid="cad-viewport"]').getAttribute('data-selection-mode');
  const picked = async () => assert.ok(!(await page.locator('.cad-app').getAttribute('data-selected-kind')));
  assert.equal(await edgeButton.getAttribute('data-command-id'), 'part.measureEdge');
  assert.equal(await areaButton.getAttribute('data-command-id'), 'part.measureArea');
  assert.equal(await edgeButton.isDisabled(), true);
  assert.equal(await edgeButton.getAttribute('title'), 'Длина ребра — Сначала постройте тело');
  assert.equal(await areaButton.isDisabled(), true);
  assert.equal(await areaButton.getAttribute('title'), 'Площадь — Сначала постройте тело');
  for (const label of ['Длина ребра', 'Площадь']) {
    await page.locator('.live-search').fill(label);
    const result = page.locator('.live-search-results button').filter({ hasText: label }).first();
    await result.waitFor();
    assert.equal(await result.isDisabled(), true);
    assert.equal(await result.getAttribute('title'), `${label} — Сначала постройте тело`);
  }
  await page.locator('.live-search').fill('');
  await makeXYRectangleSketch(page, 60, 40);
  await runExtrudeCase(page, id, {
    direction: 'forward', reverse: false, symmetric: false, bounds: B,
    boundsText: '-30,-20,0,30,20,10', label: 'measure-edge-area',
  });
  const baseline = (await saveFusionDocument(page, id)).document;

  // Ribbon activation: edge length, two real edges, Escape cancel lifecycle.
  assert.equal(await edgeButton.isEnabled(), true);
  assert.equal(await edgeButton.getAttribute('title'), 'Длина ребра');
  assert.equal(await areaButton.isEnabled(), true);
  // In plan view the vertical edge projects to a point shared with two horizontal edges.
  await page.locator('.live-cube-tile[data-cube-direction="1,1,1"]').click();
  await page.waitForFunction(() => !document.querySelector('[data-testid="cad-viewport"]')?.getAttribute('data-camera-position')?.startsWith('0.000000,0.000000,'));
  await edgeButton.click();
  await panel(page).waitFor();
  assert.equal(await panel(page).getAttribute('data-measure-mode'), 'edge');
  assert.equal(await active(), 'part.measureEdge');
  assert.equal(await mode(), 'edge');
  assert.equal(await panel(page).locator('[data-measure-prompt="edge"]').textContent(), 'Выберите ребро модели для измерения');
  await shot(page, 'desktop-01-edge-prompt.png');
  await clickWorld(page, [0, 20, 10]);
  await waitMetric(page, 'solid-edge-length', 60);
  assert.match(await panel(page).locator('[data-measure="solid-edge-length"]').textContent(), /Длина ребра.*60 мм/s);
  assert.equal(await panel(page).locator('[data-measure="solid-face-area"]').count(), 0);
  await clickWorld(page, [30, 20, 5]);
  await waitMetric(page, 'solid-edge-length', 10);
  assert.match(await panel(page).locator('[data-measure="solid-edge-length"]').textContent(), /10 мм/);
  await shot(page, 'desktop-02-edge-result.png');
  await page.keyboard.press('Escape');
  await panel(page).waitFor({ state: 'detached' });
  assert.equal(await active(), '');
  assert.equal(await mode(), 'none');
  await picked();
  await page.waitForFunction(() => document.querySelector('.live-status')?.textContent?.includes('Команда отменена'));

  // Search activation: face area on top and side faces, close button cancel.
  await page.locator('.live-search').fill('Площадь');
  const areaResult = page.locator('.live-search-results button').filter({ hasText: 'Площадь' }).first();
  await areaResult.waitFor();
  assert.equal(await areaResult.isEnabled(), true);
  await areaResult.click();
  await panel(page).waitFor();
  assert.equal(await panel(page).getAttribute('data-measure-mode'), 'face');
  assert.equal(await active(), 'part.measureArea');
  assert.equal(await mode(), 'face');
  assert.equal(await panel(page).locator('[data-measure-prompt="face"]').textContent(), 'Выберите грань модели для измерения');
  await clickWorld(page, [0, 0, 10]);
  await waitMetric(page, 'solid-face-area', 2400);
  assert.match(await panel(page).locator('[data-measure="solid-face-area"]').textContent(), /Площадь.*2400 мм²/s);
  assert.equal(await panel(page).locator('[data-measure="solid-edge-length"]').count(), 0);
  await clickWorld(page, [0, 20, 5]);
  await waitMetric(page, 'solid-face-area', 600);
  assert.match(await panel(page).locator('[data-measure="solid-face-area"]').textContent(), /600 мм²/);
  await clickWorld(page, [30, 0, 5]);
  await waitMetric(page, 'solid-face-area', 400);
  assert.match(await panel(page).locator('[data-measure="solid-face-area"]').textContent(), /400 мм²/);
  await shot(page, 'desktop-03-face-result.png');
  await page.locator('.live-measure-close').click();
  await panel(page).waitFor({ state: 'detached' });
  assert.equal(await active(), '');
  assert.equal(await mode(), 'none');
  await picked();
  await page.locator('.live-cube-tile[data-cube-direction="0,0,1"]').click();
  await page.waitForFunction(() => document.querySelector('[data-testid="cad-viewport"]')?.getAttribute('data-camera-position')?.startsWith('0.000000,0.000000,'));

  // Marking menu activation: edge length, measured value, footer close.
  await page.locator('.live-scene').click({ button: 'right', position: { x: 500, y: 400 } });
  const edgeContext = page.locator('[data-context-command="part.measureEdge"]');
  const areaContext = page.locator('[data-context-command="part.measureArea"]');
  await edgeContext.waitFor();
  assert.equal(await edgeContext.isEnabled(), true);
  assert.equal(await edgeContext.getAttribute('title'), 'Длина ребра');
  assert.equal(await areaContext.isEnabled(), true);
  assert.equal(await areaContext.getAttribute('title'), 'Площадь');
  await edgeContext.click();
  await panel(page).waitFor();
  assert.equal(await panel(page).getAttribute('data-measure-mode'), 'edge');
  await clickWorld(page, [0, 20, 10]);
  await waitMetric(page, 'solid-edge-length', 60);
  await page.locator('.live-measure-done').click();
  await panel(page).waitFor({ state: 'detached' });
  assert.equal(await active(), '');

  // Existing Measure distance/model-summary remains intact.
  await page.locator('.live-top [data-native-command="MeasureCommand"][data-command-id="part.measure"]').click();
  await panel(page).waitFor();
  assert.equal(await panel(page).getAttribute('data-measure-mode'), 'none');
  await waitStatus(page, 'ready');
  await waitMetric(page, 'volume', 24000, 1e-4);
  await page.keyboard.press('Escape');
  await panel(page).waitFor({ state: 'detached' });

  assert.deepEqual((await saveFusionDocument(page, id)).document, baseline);
  assertNoPageErrors(errors, 'Fusion Measure edge area desktop');
  console.log('Fusion Measure edge/area desktop browser PASS');
} finally {
  await browser.close();
}
