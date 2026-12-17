import assert from 'node:assert/strict';
import path from 'node:path';
import { assertNoPageErrors, createFusionPart, launchFusionBrowser, newFusionPage, saveFusionDocument } from './FusionBrowserHarness.mjs';
import { waitSolvedOverlay } from './M3BrowserHarness.mjs';
import {
  assertMeasure, clickWorld, commitPanel, home, makeXYRectangleSketch, outDir, prepareOut,
  runExtrudeCase, shot, waitReady,
} from './fusion-solid-flow-support.mjs';

const title = 'Fusion Solid Hole Flow';
const B = { minX: -30, minY: -20, minZ: 0, maxX: 30, maxY: 20, maxZ: 10 };
const holeVolume = 24000 - Math.PI * 36 * 10;
let browser, page, errors, projectId, failure;
const boundsText = () => page.locator('[data-testid="cad-viewport"]').getAttribute('data-bounds');
try {
  await prepareOut();
  browser = await launchFusionBrowser();
  ({ page, errors } = await newFusionPage(browser));
  await page.goto(home, { waitUntil: 'networkidle' });
  projectId = await createFusionPart(page, title);
  await makeXYRectangleSketch(page, 60, 40);
  await runExtrudeCase(page, projectId, {
    direction: 'forward', reverse: false, symmetric: false, bounds: B, boundsText: '-30,-20,0,30,20,10', label: 'plate',
  });

  const holeButton = page.locator('.live-top [data-native-command="FusionHoleCommand"]');
  const hole = page.locator('.live-hole-wizard');
  const primary = hole.locator('.hole-primary');
  assert.equal(await holeButton.isEnabled(), true, 'guided Hole must be enabled on a fresh extruded body');

  // Dismiss/cancel through the wizard close button and Escape leaves no sketch/feature.
  await holeButton.click();
  await hole.waitFor();
  assert.equal(await hole.getAttribute('data-hole-stage'), 'support');
  await page.locator('.live-parameters[data-command="part.sketch.create"]').waitFor();
  await hole.getByRole('button', { name: 'Закрыть мастер отверстия' }).click();
  await hole.waitFor({ state: 'detached' });
  assert.equal(await page.locator('.live-workarea').getAttribute('data-active-command'), '');
  await holeButton.click();
  await hole.waitFor();
  await page.locator('.live-parameters[data-command="part.sketch.create"]').waitFor();
  await page.keyboard.press('Escape');
  await hole.waitFor({ state: 'detached' });
  assert.equal(await page.locator('.cad-app').getAttribute('data-sketch-count'), '1');
  assert.equal((await saveFusionDocument(page, projectId)).document.features.length, 1);

  // Real guided through-hole: support face -> support sketch -> circle -> finish -> cut -> complete.
  await holeButton.click();
  await hole.waitFor();
  await page.locator('[data-testid="cad-viewport"][data-selection-mode="face"]').waitFor();
  await page.waitForTimeout(300);
  await clickWorld(page, [0, 0, 10]);
  await page.locator('.cad-app[data-selected-kind="face"]').waitFor();
  await shot(page, '01-hole-support.png');
  await page.locator('.live-parameters[data-command="part.sketch.create"] .live-commit').click();
  await page.locator('.cad-app[data-sketch-count="2"]').waitFor();
  await page.locator('.live-workarea[data-workspace="sketch"]').waitFor();
  const holeSketchId = await page.locator('.cad-app').getAttribute('data-active-sketch-id');
  await hole.locator('[data-hole-step="circle"].current').waitFor();
  assert.equal(await primary.textContent(), 'Нарисовать окружность');
  assert.equal(await primary.isEnabled(), true);
  await primary.click();
  const circle = page.locator('.live-parameters[data-command="sketch.circle"]');
  await circle.waitFor();
  await page.locator('[data-testid="cad-sketch-interaction"][data-tool="circle"]').waitFor();
  const center = await page.evaluate(() => {
    const ctm = document.querySelector('[data-sketch-layer="grid"] > g')?.getScreenCTM();
    if (!ctm) throw new Error('Missing Sketch CTM');
    const point = new DOMPoint(0, 0).matrixTransform(ctm);
    return [point.x, point.y];
  });
  await page.mouse.click(...center);
  await circle.getByLabel(/^Диаметр/).fill('12');
  await page.keyboard.press('Enter');
  await circle.waitFor({ state: 'detached' });
  await waitSolvedOverlay(page, 1, 'hole circle');
  await hole.locator('[data-hole-step="finish"].current').waitFor();
  assert.equal(await primary.textContent(), 'Завершить эскиз');
  await shot(page, '02-hole-circle.png');
  await primary.click();
  await page.locator('.live-workarea[data-workspace="solid"]').waitFor();
  await hole.locator('[data-hole-step="cut"].current').waitFor();
  assert.equal(await primary.textContent(), 'Вырезать сквозь тело');
  await primary.click();
  const cut = page.locator('.live-parameters[data-command="part.cutExtrude"]');
  await cut.waitFor();
  assert.equal(await cut.locator('[data-profile-id]').getAttribute('data-profile-id'), holeSketchId);
  await commitPanel(page, cut);
  await waitReady(page, 2);
  await hole.locator('[data-hole-step="cut"].passed').waitFor();
  assert.equal(await primary.textContent(), 'Готово');
  const doc = (await saveFusionDocument(page, projectId)).document;
  assert.deepEqual(doc.features.map((item) => item.type), ['extrude', 'cut-extrude']);
  assert.equal(doc.features[1].parameters.end, 'through-all');
  assert.equal(doc.features[1].parameters.sketchId, holeSketchId);
  assert.ok(doc.sketches[1].support.startsWith('ref_'), 'hole sketch must use captured face StableRef');
  assertMeasure(doc, { volume: holeVolume, bounds: B, featureCount: 2, stableReferenceCount: 1 }, 'hole');
  assert.equal(await boundsText(), '-30,-20,0,30,20,10');
  await shot(page, '03-hole-complete.png');
  await primary.click();
  await hole.waitFor({ state: 'detached' });
  assert.equal((await saveFusionDocument(page, projectId)).document.features.length, 2);
  assertNoPageErrors(errors, 'Fusion guided hole');
  console.log('Fusion guided hole PASS');
} catch (error) {
  failure = error;
  if (page) await page.screenshot({ path: path.join(outDir, 'failure-hole.png') }).catch(() => {});
} finally {
  await browser?.close().catch(() => {});
}
if (failure) throw failure;
