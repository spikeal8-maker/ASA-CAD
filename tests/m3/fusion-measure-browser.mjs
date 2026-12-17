import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  assertNoPageErrors, atFusionEditor, fusionLauncher, launchFusionBrowser, newFusionPage, saveFusionDocument,
} from './FusionBrowserHarness.mjs';
import {
  addLine, arc, breakExtrudedSketch, circle, clickEntity, createFusionXYSketch, dismiss, expectMetrics,
  finishExtrude, metric, noSnap, openRibbon, openSearch, panel, part, quick, rectangle, waitMetric, waitStatus,
} from './FusionMeasureHarness.mjs';

const base = process.env.ASA_CAD_SHELL_URL ?? 'http://127.0.0.1:8090/';
const shots = process.env.ASA_FUSION_MEASURE_SHOTS ?? path.join(os.tmpdir(), 'opencode', 'fusion-measure');
mkdirSync(shots, { recursive: true });
const PI = Math.PI;
const shot = (page, name) => page.screenshot({ path: path.join(shots, name) });
const browser = await launchFusionBrowser();
try {
  {
    const { page, errors } = await newFusionPage(browser);
    const title = 'Fusion Measure solid';
    const id = await part(page, base, title);
    const ribbon = page.locator('.live-top [data-native-command="MeasureCommand"]');
    assert.equal(await ribbon.count(), 1, 'solid ribbon exposes MeasureCommand');
    assert.equal(await ribbon.getAttribute('data-command-id'), 'part.measure');
    assert.equal(await ribbon.isEnabled(), true, 'MeasureCommand must be enabled');
    await openRibbon(page);
    await waitStatus(page, 'empty');
    assert.match(await panel(page).textContent(), /нет тела/);
    await shot(page, '01-solid-empty.png');
    await dismiss(page, 'close');
    await openSearch(page);
    await dismiss(page, 'escape');
    await createFusionXYSketch(page);
    await noSnap(page);
    await rectangle(page, 60, 40);
    await finishExtrude(page, 10);
    const stable = (await saveFusionDocument(page, id)).document;
    await openRibbon(page);
    await waitStatus(page, 'ready');
    await expectMetrics(page, {
      'extent-x': 60, 'extent-y': 40, 'extent-z': 10, 'max-size': 60, volume: [24000, 1e-4], 'feature-count': [1, 0],
    });
    assert.match(await panel(page).locator('[data-measure="overall-size"]').textContent(), /60 × 40 × 10/);
    await shot(page, '02-solid-measure.png');
    await quick(page, 'system.undo').click();
    await waitStatus(page, 'empty');
    assert.match(await panel(page).textContent(), /нет тела/);
    await quick(page, 'system.redo').click();
    await waitMetric(page, 'volume', 24000, 1e-4);
    await waitStatus(page, 'ready');
    await dismiss(page, 'footer');
    assert.deepEqual((await saveFusionDocument(page, id)).document, stable, 'Measure must not mutate the document');
    await page.locator('.live-quickbar .live-brand').click();
    await fusionLauncher(page).waitFor();
    await fusionLauncher(page).getByRole('button', { name: `Продолжить: ${title}`, exact: true }).click();
    await atFusionEditor(page, id, 1);
    await page.locator('.cad-app[data-feature-count="1"][data-recompute-status="clean"]').waitFor({ timeout: 120_000 });
    await openSearch(page);
    await waitMetric(page, 'volume', 24000, 1e-4);
    await expectMetrics(page, { 'extent-x': 60 });
    await dismiss(page, 'escape');
    assert.deepEqual((await saveFusionDocument(page, id)).document, stable, 'Reopen + Measure must keep document');
    await breakExtrudedSketch(page);
    await openRibbon(page);
    await waitStatus(page, 'error');
    assert.match(await panel(page).getByRole('alert').textContent(), /Не удалось измерить модель/);
    assert.equal(await panel(page).locator('[data-measure="volume"]').count(), 0, 'error shows no fake values');
    await shot(page, '03-solid-error.png');
    await dismiss(page, 'close');
    assertNoPageErrors(errors, 'Fusion Measure solid');
  }
  {
    const { page, errors } = await newFusionPage(browser);
    const id = await part(page, base, 'Fusion Measure sketch');
    await createFusionXYSketch(page);
    await noSnap(page);
    await openRibbon(page);
    await waitStatus(page, 'empty');
    assert.match(await panel(page).textContent(), /Нажмите элемент эскиза/);
    await dismiss(page, 'escape');
    await rectangle(page, 60, 40);
    await openSearch(page);
    await waitMetric(page, 'profile-area', 2400);
    await shot(page, '04-sketch-profile.png');
    await dismiss(page, 'close');
    await circle(page, [0, 0], 12, 5);
    const netArea = 2400 - 36 * PI;
    await openRibbon(page);
    await waitMetric(page, 'profile-area', netArea, 1e-3);
    await clickEntity(page, 4);
    await waitMetric(page, 'circle-radius', 6);
    await expectMetrics(page, {
      'circle-diameter': 12, 'circle-circumference': [12 * PI, 1e-6], 'circle-area': [36 * PI, 1e-6],
    });
    assert.match(await panel(page).textContent(), /37,699/);
    await shot(page, '05-sketch-circle.png');
    await clickEntity(page, 0);
    await waitMetric(page, 'line-length', 60);
    await clickEntity(page, 1);
    await waitMetric(page, 'line-length', 40);
    await clickEntity(page, 0);
    await waitMetric(page, 'pair-angle', 90, 1e-4);
    await expectMetrics(page, { 'pair-distance': [0, 1e-9] });
    await clickEntity(page, 2);
    await waitMetric(page, 'line-length', 60);
    await waitMetric(page, 'profile-area', netArea, 1e-3);
    assert.equal(await panel(page).locator('[data-measure="pair-angle"]').count(), 0, 'third pick restarts');
    await clickEntity(page, 0);
    await waitMetric(page, 'pair-distance', 40);
    await waitMetric(page, 'pair-angle', 0, 1e-6);
    await shot(page, '06-sketch-pair.png');
    await quick(page, 'system.undo').click();
    await waitMetric(page, 'profile-area', 2400);
    await quick(page, 'system.redo').click();
    await waitMetric(page, 'profile-area', netArea, 1e-3);
    await dismiss(page, 'close');
    await arc(page, [20, -10], 15, [35, -10], [20, 5], 6);
    const before = (await saveFusionDocument(page, id)).document;
    await openSearch(page);
    await clickEntity(page, 1);
    await clickEntity(page, 5);
    await waitMetric(page, 'arc-radius', 15);
    await expectMetrics(page, {
      'arc-diameter': 30, 'arc-length': [15 * PI / 2, 1e-6], 'arc-angle': [90, 1e-6], 'arc-chord': [15 * Math.SQRT2, 1e-6],
    });
    await shot(page, '07-sketch-arc.png');
    await dismiss(page, 'escape');
    assert.deepEqual((await saveFusionDocument(page, id)).document, before, 'Sketch Measure is read-only');
    assertNoPageErrors(errors, 'Fusion Measure sketch');
  }
  {
    const { page, errors } = await newFusionPage(browser);
    const id = await part(page, base, 'Fusion Measure angles');
    await createFusionXYSketch(page);
    await noSnap(page);
    await addLine(page, 60, 0);
    await addLine(page, 60, 30);
    await addLine(page, 60, 45);
    const doc = (await saveFusionDocument(page, id)).document;
    assert.deepEqual(doc.sketches[0].entities.map(entity => entity.type), ['line', 'line', 'line']);
    const line30 = doc.sketches[0].entities[1].data;
    assert.ok(Math.abs(line30.to[0] - line30.from[0] - 60 * Math.cos(PI / 6)) <= 0.02, '30° dx');
    assert.ok(Math.abs(line30.to[1] - line30.from[1] - 30) <= 0.02, '30° dy');
    await openSearch(page);
    await waitStatus(page, 'empty');
    await clickEntity(page, 0);
    await waitMetric(page, 'line-length', 60, 1e-3);
    await clickEntity(page, 1);
    await waitMetric(page, 'pair-angle', 30, 1e-4);
    await expectMetrics(page, { 'pair-distance': [0, 1e-6] });
    await clickEntity(page, 0);
    await clickEntity(page, 2);
    await waitMetric(page, 'pair-angle', 45, 1e-4);
    await expectMetrics(page, { 'pair-distance': [0, 1e-6] });
    await shot(page, '08-sketch-angles.png');
    await clickEntity(page, 1);
    await waitMetric(page, 'line-length', 60, 1e-3);
    assert.equal(await panel(page).locator('[data-measure="pair-angle"]').count(), 0, 'selection restart');
    await dismiss(page, 'close');
    assertNoPageErrors(errors, 'Fusion Measure angles');
  }
  console.log('Fusion Measure browser PASS (solid + sketch + angles)');
} finally {
  await browser.close();
}
