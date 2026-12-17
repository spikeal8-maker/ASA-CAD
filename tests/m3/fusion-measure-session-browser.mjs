import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  assertNoPageErrors, createFusionXYSketch, launchFusionBrowser, newFusionPage, saveFusionDocument,
} from './FusionBrowserHarness.mjs';
import {
  addLinearDimension, clickEntity, dismiss, editFirstDimension, finishExtrude, homeAndContinue,
  metric, noSnap, openRibbon, panel, part, rectangle, waitMetric, waitStatus,
} from './FusionMeasureHarness.mjs';

const base = process.env.ASA_CAD_SHELL_URL ?? 'http://127.0.0.1:8090/';
const shots = process.env.ASA_FUSION_MEASURE_SHOTS ?? path.join(os.tmpdir(), 'opencode', 'fusion-measure');
mkdirSync(shots, { recursive: true });
const shot = (page, name) => page.screenshot({ path: path.join(shots, name) });
const browser = await launchFusionBrowser();
try {
  {
    const { page, errors } = await newFusionPage(browser);
    const title = 'Fusion Measure session';
    const id = await part(page, base, title);
    await createFusionXYSketch(page);
    await noSnap(page);
    await rectangle(page, 60, 40);
    await finishExtrude(page, 10);
    await saveFusionDocument(page, id);
    await openRibbon(page);
    await waitStatus(page, 'ready');
    await waitMetric(page, 'volume', 24000, 1e-4);
    await homeAndContinue(page, title, id, 1);
    await page.waitForTimeout(250);
    assert.equal(await panel(page).count(), 0, 'Measure must not stay open after home/continue');
    await page.locator('.cad-app[data-feature-count="1"][data-recompute-status="clean"]').waitFor({ timeout: 120_000 });
    await openRibbon(page);
    await waitStatus(page, 'ready');
    await waitMetric(page, 'volume', 24000, 1e-4);
    await page.locator('[data-timeline-sketch]').first().click();
    await page.locator('.live-workarea[data-workspace="sketch"]').waitFor();
    await page.locator('[data-testid="fusion-measure-panel"][data-measure-workspace="sketch"]').waitFor();
    assert.equal(await panel(page).locator('[data-measure="volume"]').count(), 0, 'solid results must not flash in sketch mode');
    assert.equal((await panel(page).textContent()).includes('24000'), false, 'stale solid value visible after switch');
    await waitMetric(page, 'profile-area', 2400, 1e-6);
    await shot(page, '09-session-sketch-switch.png');
    await dismiss(page, 'escape');
    assertNoPageErrors(errors, 'Fusion Measure session');
  }
  {
    const { page, errors } = await newFusionPage(browser);
    const id = await part(page, base, 'Fusion Measure dimension');
    await createFusionXYSketch(page);
    await noSnap(page);
    await rectangle(page, 60, 40);
    await clickEntity(page, 0);
    await addLinearDimension(page, 60);
    await editFirstDimension(page, 80);
    const before = (await saveFusionDocument(page, id)).document;
    assert.equal(before.dimensions[0].value, 80, 'dimension value 80 persisted');
    const persisted = before.sketches[0].entities[0].data;
    assert.ok(Math.abs(Math.hypot(persisted.to[0] - persisted.from[0], persisted.to[1] - persisted.from[1]) - 60) <= 1e-6,
      'persisted line coordinates remain 60 while solver renders 80');
    await openRibbon(page);
    await waitMetric(page, 'profile-area', 3200, 1e-3);
    await clickEntity(page, 0);
    await waitMetric(page, 'line-length', 80, 1e-3);
    await shot(page, '10-solved-dimension-sketch.png');
    await dismiss(page, 'close');
    assert.deepEqual((await saveFusionDocument(page, id)).document, before, 'solved sketch Measure is read-only');
    await finishExtrude(page, 10);
    await openRibbon(page);
    await waitStatus(page, 'ready');
    await waitMetric(page, 'volume', 32000, 1e-2);
    assert.ok(Math.abs((await metric(page, 'extent-x')) - 80) <= 1e-6, 'model Measure uses solved 80 width');
    await shot(page, '11-solved-dimension-model.png');
    await dismiss(page, 'escape');
    assertNoPageErrors(errors, 'Fusion Measure dimension');
  }
  console.log('Fusion Measure session/dimension browser PASS');
} finally {
  await browser.close();
}
