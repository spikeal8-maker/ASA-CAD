import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createFusionXYSketch, saveFusionDocument } from './FusionBrowserHarness.mjs';
import { circle, clickEntity, noSnap, rectangle } from './FusionMeasureHarness.mjs';

export { circle, finishExtrude } from './FusionMeasureHarness.mjs';
export const home = new URL(process.env.ASA_CAD_SHELL_URL ?? 'http://127.0.0.1:8090/').href;
export const outDir = process.env.ASA_FUSION_PARAMETERS_DIR ?? path.join(os.tmpdir(), 'opencode', 'fusion-parameters');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const P = '[data-testid="fusion-parameters-panel"]';
export const panel = (page) => page.locator(P);
export const near = (actual, expected, tolerance = 1e-6, label = 'value') => assert.ok(
  Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance, `${label}: ${actual} != ${expected}`);
export function prepareOut() { mkdirSync(outDir, { recursive: true }); }
export async function shot(page, name) {
  assert.deepEqual(await page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]), [1920, 1080, 1], 'screenshot viewport must be 1920x1080');
  await page.screenshot({ path: path.join(outDir, name) });
}
export const active = (page) => page.evaluate(() => ({
  cad: document.activeElement?.matches('.cad-app') === true,
  label: document.activeElement?.getAttribute('aria-label') || '',
  tag: document.activeElement?.tagName || '',
}));
export const waitClean = (page, features = 0) => page.locator(
  `.cad-app[data-feature-count="${features}"][data-runtime-status="ready"][data-recompute-status="clean"]`,
).waitFor({ timeout: 120000 });
export const saved = async (page, id) => (await saveFusionDocument(page, id)).document;

export function measure(doc, label) {
  prepareOut();
  const file = path.join(outDir, `oracle-${label}-${process.pid}.json`);
  writeFileSync(file, JSON.stringify(doc));
  const cli = path.join(root, 'vendor/toubkal/node_modules/tsx/dist/cli.mjs');
  const out = execFileSync(process.execPath, [cli, path.join(root, 'tests/m3/fusion-solid-measure.ts'), file], {
    cwd: root, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024,
  });
  return JSON.parse(out.trim().split('\n').at(-1));
}

export function assertMeasure(doc, expected, label) {
  const result = measure(doc, label);
  near(result.volume, expected.volume, expected.volumeTolerance ?? 1e-3, `${label}.volume`);
  for (const key of ['minX', 'minY', 'minZ', 'maxX', 'maxY', 'maxZ']) {
    near(result.bounds[key], expected.bounds[key], expected.boundsTolerance ?? 1e-4, `${label}.bounds.${key}`);
  }
  if (expected.featureCount !== undefined) assert.equal(result.featureCount, expected.featureCount, `${label}.featureCount`);
  for (const cylinder of expected.cylinders ?? []) {
    assert.ok(result.cylinders.some((actual) => Math.abs((actual.radius ?? 0) - cylinder.radius) <= 1e-3
      && (cylinder.centroid === undefined || actual.centroid.every((value, index) => Math.abs(value - cylinder.centroid[index]) <= 1e-3))),
    `${label}: cylinder ${JSON.stringify(cylinder)} not in ${JSON.stringify(result.cylinders)}`);
  }
  return result;
}

export async function openParameters(page, workspace = 'solid', via = 'ribbon') {
  if (via === 'search') {
    await page.locator('.live-search').fill('Изменить параметры');
    const results = page.locator('.live-search-results');
    await results.waitFor();
    const result = results.locator('button').filter({ hasText: 'Изменить параметры' }).first();
    await result.waitFor();
    assert.equal(await result.isEnabled(), true, 'ChangeParameterCommand search result must be enabled');
    await result.click();
  } else if (workspace === 'sketch') {
    const group = page.locator('.live-sketch-ribbon [data-sketch-group="SketchModifyPanel"]');
    await group.scrollIntoViewIfNeeded();
    await group.click();
    const menu = page.locator('.live-sketch-menu[data-menu-level="0"]').first();
    await menu.waitFor();
    const item = menu.locator('[data-native-menu-command="ChangeParameterCommand"]');
    await item.waitFor();
    assert.equal(await item.isEnabled(), true, 'ChangeParameterCommand must be enabled in sketch workspace');
    await item.click();
  } else {
    await page.locator('.live-top [data-native-group="SolidModifyPanel"]').click();
    const menu = page.locator('.live-menu').first();
    await menu.waitFor();
    const item = menu.locator('[data-native-menu-command="ChangeParameterCommand"]');
    await item.waitFor();
    assert.equal(await item.isEnabled(), true, 'ChangeParameterCommand must be enabled in solid workspace');
    await item.click();
  }
  await panel(page).waitFor();
  return panel(page);
}

export async function closeParameters(page, how = 'cancel') {
  if (how === 'escape') await page.keyboard.press('Escape');
  else if (how === 'cancel') await panel(page).locator('[data-parameters-cancel]').click();
  else if (how === 'ok') await panel(page).locator('[data-parameters-ok]').click();
  else await panel(page).locator('[data-parameters-close]').click();
  await panel(page).waitFor({ state: 'detached' });
  assert.equal((await active(page)).cad, true, `focus must return to .cad-app after ${how}`);
}

export async function addSketchDimension(page, entityIndex, label, value) {
  await clickEntity(page, entityIndex);
  await page.locator('.live-search').fill(label);
  const result = page.locator('.live-search-results button').filter({ hasText: label }).first();
  await result.waitFor();
  assert.equal(await result.isEnabled(), true, `${label} must be enabled for the selected edge`);
  await result.click();
  const dialog = page.locator('.live-parameters[data-command^="dimension."]');
  await dialog.waitFor();
  await dialog.locator('input[type="number"], input[aria-label="Размер"]').first().fill(String(value));
  await dialog.locator('.live-commit').click();
  await dialog.waitFor({ state: 'detached' });
}

export async function rectangleSketchWithDimensions(page) {
  await createFusionXYSketch(page);
  await noSnap(page);
  await rectangle(page, 60, 40);
  await addSketchDimension(page, 0, 'Горизонтальный размер', 60);
  await addSketchDimension(page, 1, 'Вертикальный размер', 40);
}

export async function circleSketch(page, diameter = 12, center = [0, 0]) {
  await createFusionXYSketch(page);
  await noSnap(page);
  await circle(page, center, diameter, 1);
  await clickEntity(page, 0);
  await page.locator('.live-search').fill('Диаметр');
  const result = page.locator('.live-search-results button').filter({ hasText: 'Диаметр' }).first();
  await result.waitFor();
  assert.equal(await result.isEnabled(), true, 'Diameter dimension must be enabled for the selected circle');
  await result.click();
  const dialog = page.locator('.live-parameters[data-command="dimension.diameter"]');
  await dialog.waitFor();
  await dialog.locator('input[type="number"], input[aria-label="Размер"]').first().fill(String(diameter));
  await dialog.locator('.live-commit').click();
  await dialog.waitFor({ state: 'detached' });
  await page.locator('.live-search').fill('');
  await page.locator('.live-search-results').waitFor({ state: 'detached' });
}
