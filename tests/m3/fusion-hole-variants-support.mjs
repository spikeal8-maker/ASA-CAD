import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { mkdirSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { clickWorld, commitPanel, home, near, waitReady } from './fusion-solid-flow-support.mjs';
import { waitSolvedOverlay } from './M3BrowserHarness.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const outDir = process.env.ASA_FUSION_HOLE_DIR ?? path.join(os.tmpdir(), 'opencode', 'fusion-hole-variants');
export { clickWorld, commitPanel, home, near, waitReady };

export async function prepareOut() { await mkdir(outDir, { recursive: true }); }
export async function shot(page, name) {
  assert.deepEqual(await page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]), [1920, 1080, 1], 'viewport must be 1920x1080');
  await page.screenshot({ path: path.join(outDir, name) });
}
export function measureHole(doc, label) {
  mkdirSync(outDir, { recursive: true });
  const file = path.join(outDir, `measure-${label}-${process.pid}.json`);
  writeFileSync(file, JSON.stringify(doc));
  const cli = path.join(root, 'vendor/toubkal/node_modules/tsx/dist/cli.mjs');
  const out = execFileSync(process.execPath, [cli, path.join(root, 'tests/m3/fusion-hole-measure.ts'), file], {
    cwd: root, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024,
  });
  return JSON.parse(out.trim().split('\n').slice(-1)[0]);
}
export function assertHoleMeasure(doc, expected, label) {
  assert.deepEqual(doc.features.map((feature) => feature.type), ['extrude', 'cut-extrude'], `${label}: feature types`);
  const result = measureHole(doc, label);
  near(result.volume, expected.volume, `${label}.volume`, expected.volumeTolerance ?? 1e-3);
  for (const key of ['minX', 'minY', 'minZ', 'maxX', 'maxY', 'maxZ']) {
    near(result.bounds[key], expected.bounds[key], `${label}.bounds.${key}`, expected.boundsTolerance ?? 1e-4);
  }
  assert.equal(result.featureCount, expected.featureCount ?? 2, `${label}.featureCount`);
  assert.equal(result.stableReferenceCount, expected.stableReferenceCount ?? 1, `${label}.stableReferenceCount`);
  for (const cylinder of expected.cylinders ?? []) {
    const match = result.cylinders.find((actual) => Math.abs(actual.radius - cylinder.radius) <= 1e-3
      && actual.centroid.every((value, index) => Math.abs(value - cylinder.centroid[index]) <= 1e-3));
    assert.ok(match, `${label}: cylinder ${JSON.stringify(cylinder)} not in ${JSON.stringify(result.cylinders)}`);
    if (cylinder.area !== undefined) near(match.area, cylinder.area, `${label}.cylinder[${cylinder.radius}].area`, 1e-2);
  }
  assert.equal(result.cylinders.length, (expected.cylinders ?? []).length, `${label}: cylinder count`);
  for (const cone of expected.cones ?? []) {
    const match = result.cones.find((actual) => Math.abs(Math.abs(actual.semiAngle) - cone.semiAngle) <= 1e-3
      && (cone.centroidZMin === undefined || actual.centroid[2] >= cone.centroidZMin)
      && (cone.centroidZMax === undefined || actual.centroid[2] <= cone.centroidZMax));
    assert.ok(match, `${label}: cone ${JSON.stringify(cone)} not in ${JSON.stringify(result.cones)}`);
    if (cone.area !== undefined) near(match.area, cone.area, `${label}.cone.area`, 1e-2);
  }
  assert.equal(result.cones.length, (expected.cones ?? []).length, `${label}: cone count`);
  return result;
}

export const holeLocator = (page) => page.locator('.live-hole-wizard');
export const holeButton = (page) => page.locator('.live-top [data-native-command="FusionHoleCommand"]');

export async function openHoleWizard(page) {
  await holeButton(page).click();
  const hole = holeLocator(page);
  await hole.waitFor();
  assert.equal(await hole.getAttribute('data-hole-stage'), 'support');
  return hole;
}

export async function dismissWithEscape(page) {
  await page.keyboard.press('Escape');
  await holeLocator(page).waitFor({ state: 'detached' });
}

export async function drawWizardHole(page, hole, diameter = 12) {
  await page.locator('[data-testid="cad-viewport"][data-selection-mode="face"]').waitFor();
  await page.waitForTimeout(250);
  await clickWorld(page, [0, 0, 10]);
  await page.locator('.cad-app[data-selected-kind="face"]').waitFor();
  await page.locator('.live-parameters[data-command="part.sketch.create"] .live-commit').click();
  await page.locator('.cad-app[data-sketch-count="2"]').waitFor();
  await page.locator('.live-workarea[data-workspace="sketch"]').waitFor();
  const sketchId = await page.locator('.cad-app').getAttribute('data-active-sketch-id');
  assert.ok(sketchId, 'hole sketch id missing');
  await hole.locator('[data-hole-step="circle"].current').waitFor();
  await hole.locator('.hole-primary').click();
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
  await circle.getByLabel(/^Диаметр/).fill(String(diameter));
  await page.keyboard.press('Enter');
  await circle.waitFor({ state: 'detached' });
  await waitSolvedOverlay(page, 1, 'hole circle');
  await hole.locator('[data-hole-step="finish"].current').waitFor();
  await hole.locator('.hole-primary').click();
  await page.locator('.live-workarea[data-workspace="solid"]').waitFor();
  await hole.locator('[data-hole-step="cut"].current').waitFor();
  return sketchId;
}

export async function setHoleKind(hole, kind) {
  await hole.getByRole('combobox', { name: 'Тип отверстия' }).selectOption(kind);
  assert.equal(await hole.getAttribute('data-hole-kind'), kind);
}
export async function fillHoleField(hole, field, value) {
  const input = hole.locator(`[data-hole-field="${field}"]`);
  await input.fill(String(value));
  await input.dispatchEvent('change').catch(() => {});
}
export const holePrimary = (hole) => hole.locator('.hole-primary');
export const holeAlert = (hole) => hole.locator('.hole-error');

export async function openCutPanel(page, hole) {
  await holePrimary(hole).click();
  const panel = page.locator('.live-parameters[data-command="part.cutExtrude"]');
  await panel.waitFor();
  return panel;
}

export async function finishWizardAfterCut(page, hole) {
  await waitReady(page, 2);
  await hole.locator('[data-hole-step="cut"].passed').waitFor();
  assert.equal((await holePrimary(hole).textContent()).trim(), 'Готово');
  await holePrimary(hole).click();
  await hole.waitFor({ state: 'detached' });
}

export function plateBounds() {
  return { minX: -30, minY: -20, minZ: 0, maxX: 30, maxY: 20, maxZ: 10 };
}
export const PI = Math.PI;
