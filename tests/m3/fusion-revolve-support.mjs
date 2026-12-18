import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  assertNoPageErrors, atFusionEditor, createFusionPart, fusionLauncher, launchFusionBrowser, newFusionPage, saveFusionDocument,
} from './FusionBrowserHarness.mjs';
import { circle, noSnap } from './FusionMeasureHarness.mjs';
import { assertMeasure as baseMeasure, home, saved, waitClean } from './fusion-parameters-support.mjs';

export { assertNoPageErrors, atFusionEditor, circle, createFusionPart, fusionLauncher, home, launchFusionBrowser, newFusionPage, noSnap, saved, saveFusionDocument, waitClean };
export const assertMeasure = (doc, expected, label) => baseMeasure(doc, {
  ...expected, volumeTolerance: expected.volumeTolerance ?? 0.05,
}, label);
export const outDir = process.env.ASA_FUSION_REVOLVE_DIR ?? path.join(os.tmpdir(), 'opencode', 'fusion-revolve');
export const prepareOut = () => mkdirSync(outDir, { recursive: true });
export async function shot(page, name) {
  assert.deepEqual(await page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]), [1920, 1080, 1], 'shot viewport must be 1920x1080');
  await page.screenshot({ path: path.join(outDir, name) });
}
export const P = '[data-testid="fusion-revolve-panel"]';
export const panel = (page) => page.locator(P);
export const near = (a, b, t = 1e-3) => assert.ok(Number.isFinite(a) && Math.abs(a - b) <= t, `${a} != ${b}`);
export const bounds = (minX, minY, minZ, maxX, maxY, maxZ) => ({ minX, minY, minZ, maxX, maxY, maxZ });

export async function openRevolve(page, via = 'ribbon') {
  if (via === 'search') {
    await page.locator('.live-search').fill('Вращение');
    const result = page.locator('.live-search-results button:enabled').filter({ hasText: 'Вращение' }).first();
    await result.waitFor();
    await result.click();
  } else {
    await page.locator('.live-top [data-native-group="SolidCreatePanel"]').click();
    const menu = page.locator('.live-menu').first();
    await menu.waitFor();
    await menu.locator('[data-native-menu-command="Revolve"]').click();
  }
  await panel(page).waitFor();
  return panel(page);
}

export async function commitRevolve(page, panelLocator) {
  await panelLocator.locator('.live-commit').click();
  await panelLocator.waitFor({ state: 'detached' });
}

export async function reopenFusion(page, projectId, sketches, features) {
  await page.getByRole('button', { name: 'ASA CAD — на главную', exact: true }).click();
  await fusionLauncher(page).waitFor();
  await fusionLauncher(page).getByRole('button', { name: /^Продолжить:/ }).click();
  await atFusionEditor(page, projectId, sketches);
  await waitClean(page, features);
}

export async function finishSketch(page) {
  await page.locator('.live-sketch-palette [data-palette-command="sketch.finish"]').click();
  await page.locator('.live-workarea[data-workspace="solid"]').waitFor();
  await page.waitForTimeout(250);
}

export async function circleSketch(page, center, diameter, count = 1) {
  await page.locator('.live-top [data-command-id="part.sketch.create"]').click();
  const create = page.locator('.live-parameters[data-command="part.sketch.create"]');
  await create.waitFor();
  const plane = create.getByRole('combobox', { name: 'Плоскость эскиза' });
  if (!(await plane.count())) await page.locator('.live-tree [data-plane-id="XY"]').click();
  await plane.selectOption('XY');
  await create.locator('.live-commit').click();
  await page.locator(`.cad-app[data-sketch-count="${count}"]`).waitFor();
  const handle = await page.waitForFunction(() => document.querySelector('.cad-app')?.getAttribute('data-active-sketch-id'));
  const sketchId = await handle.jsonValue();
  assert.ok(sketchId, 'active sketch id must not be empty');
  await page.locator('[data-testid="cad-sketch-overlay"][data-entity-count="0"]').waitFor();
  await page.locator('.live-top[data-sketch-active="true"]').waitFor();
  await noSnap(page);
  await circle(page, center, diameter, 1);
  await finishSketch(page);
  return sketchId;
}
