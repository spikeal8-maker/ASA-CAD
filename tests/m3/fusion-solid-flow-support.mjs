import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from '../../vendor/toubkal/node_modules/three/build/three.module.js';
import { atFusionEditor, clickFusionPlane, fusionLauncher, saveFusionDocument, savedFusionProject } from './FusionBrowserHarness.mjs';
import { waitSolvedOverlay } from './M3BrowserHarness.mjs';

export const home = new URL(process.env.ASA_CAD_SHELL_URL ?? 'http://127.0.0.1:8090/').href;
export const outDir = process.env.ASA_FUSION_SOLID_FLOW_DIR ?? path.join(os.tmpdir(), 'opencode', 'fusion-solid-flow');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function prepareOut() { await mkdir(outDir, { recursive: true }); }
export async function shot(page, name) {
  assert.deepEqual(await page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]), [1920, 1080, 1], 'viewport must be 1920x1080');
  await page.screenshot({ path: path.join(outDir, name) });
}
export function near(actual, expected, label, tolerance = 1e-5) {
  assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance, `${label}: ${actual} != ${expected}`);
}
export async function waitReady(page, featureCount) {
  await page.locator(`.cad-app[data-feature-count="${featureCount}"][data-runtime-status="ready"]`).waitFor({ timeout: 120_000 });
  await page.waitForTimeout(350);
}
export async function finishSketch(page) {
  await page.locator('.live-sketch-palette [data-palette-command="sketch.finish"]').click();
  await page.locator('.live-workarea[data-workspace="solid"]').waitFor();
  await page.waitForTimeout(250);
}
export async function makeXYRectangleSketch(page, width = 60, height = 40, plane = 'XY') {
  await page.locator('.live-top [data-command-id="part.sketch.create"]').click();
  const panel = page.locator('.live-parameters[data-command="part.sketch.create"]');
  await panel.waitFor();
  await clickFusionPlane(page, plane);
  await page.locator('.cad-app[data-sketch-count="1"]').waitFor();
  const sketchId = await page.locator('.cad-app').getAttribute('data-active-sketch-id');
  assert.ok(sketchId);
  await page.locator('[data-testid="cad-sketch-overlay"][data-entity-count="0"]').waitFor();
  await page.locator('.live-sketch-ribbon [data-native-command="ShapeRectangleTwoPoint"][data-command-id="sketch.rectangle"]').click();
  const rect = page.locator('.live-parameters[data-command="sketch.rectangle"]');
  await rect.waitFor();
  await rect.locator('[data-rectangle-field="width"]').fill(String(width));
  await rect.locator('[data-rectangle-field="height"]').fill(String(height));
  await rect.locator('[data-rectangle-field="height"]').press('Enter');
  await rect.waitFor({ state: 'detached' });
  await waitSolvedOverlay(page, 4, 'rectangle');
  await finishSketch(page);
  return sketchId;
}
export async function projectWorld(page, world) {
  const viewport = page.locator('[data-testid="cad-viewport"]');
  const canvas = viewport.locator('canvas');
  const box = await canvas.boundingBox();
  assert.ok(box && box.width > 0 && box.height > 0, 'viewport canvas has no bounds');
  const state = await viewport.evaluate((node) => ({
    position: node.getAttribute('data-camera-position'), target: node.getAttribute('data-camera-target'), up: node.getAttribute('data-camera-up'),
  }));
  const vector = (text) => text.split(',').map(Number);
  const bounds = vector(await viewport.getAttribute('data-bounds'));
  const diagonal = Math.max(Math.hypot(bounds[3] - bounds[0], bounds[4] - bounds[1], bounds[5] - bounds[2]), 10);
  const camera = new THREE.PerspectiveCamera(34, box.width / box.height, Math.max(diagonal / 1000, 0.01), diagonal * 100);
  camera.position.set(...vector(state.position));
  camera.up.set(...vector(state.up));
  camera.lookAt(new THREE.Vector3(...vector(state.target)));
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  const ndc = new THREE.Vector3(...world).project(camera);
  assert.ok(Math.abs(ndc.x) < 1 && Math.abs(ndc.y) < 1, `world point ${world.join(',')} outside viewport`);
  const position={ x: (ndc.x + 1) * box.width / 2, y: (1 - ndc.y) * box.height / 2 };
  return {canvas, position, x: box.x+position.x, y: box.y+position.y};
}
export async function clickWorld(page, world, touch=false) {
  const {canvas,position}=await projectWorld(page,world);
  if(touch)await canvas.tap({position});else await canvas.click({position});
}
export async function addTopCircleSketch(page, diameter = 12) {
  await page.locator('.live-top [data-command-id="part.sketch.create"]').click();
  const panel = page.locator('.live-parameters[data-command="part.sketch.create"]');
  await panel.waitFor();
  await page.locator('[data-testid="cad-viewport"][data-selection-mode="face"]').waitFor();
  await page.waitForTimeout(300);
  await clickWorld(page, [0, 0, 10]);
  await page.locator('.live-workarea[data-workspace="sketch"]').waitFor();
  const sketchId = await page.locator('.cad-app').getAttribute('data-active-sketch-id');
  await page.waitForTimeout(250);
  await page.locator('.live-sketch-ribbon [data-native-command="CircleCenterRadius"][data-command-id="sketch.circle"]').click();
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
  await waitSolvedOverlay(page, 1, 'circle');
  await finishSketch(page);
  await page.waitForTimeout(400);
  return sketchId;
}
export async function openExtrude(page) {
  await page.locator('.live-top [data-native-command="Extrude"]').click();
  const panel = page.locator('.live-parameters[data-command="part.extrude"]');
  await panel.waitFor();
  return panel;
}
export async function openCutFromExtrude(page) {
  const extrude = await openExtrude(page);
  await extrude.getByRole('combobox', { name: 'Операция' }).selectOption('cut');
  const panel = page.locator('.live-parameters[data-command="part.cutExtrude"]');
  await panel.waitFor();
  return panel;
}
export async function commitPanel(page, panel) {
  await panel.locator('.live-commit').click();
  await panel.waitFor({ state: 'detached' });
}
export function measure(doc, label) {
  mkdirSync(outDir, { recursive: true });
  const file = path.join(outDir, `measure-${label}-${process.pid}.json`);
  writeFileSync(file, JSON.stringify(doc));
  const cli = path.join(root, 'vendor/toubkal/node_modules/tsx/dist/cli.mjs');
  const out = execFileSync(process.execPath, [cli, path.join(root, 'tests/m3/fusion-solid-measure.ts'), file], {
    cwd: root, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024,
  });
  return JSON.parse(out.trim().split('\n').at(-1));
}
export function assertMeasure(doc, expected, label) {
  const result = measure(doc, label);
  near(result.volume, expected.volume, `${label}.volume`, expected.volumeTolerance ?? 1e-3);
  for (const key of ['minX', 'minY', 'minZ', 'maxX', 'maxY', 'maxZ']) {
    near(result.bounds[key], expected.bounds[key], `${label}.bounds.${key}`, expected.boundsTolerance ?? 1e-4);
  }
  if (expected.featureCount !== undefined) assert.equal(result.featureCount, expected.featureCount, `${label}.featureCount`);
  if (expected.stableReferenceCount !== undefined) {
    assert.equal(result.stableReferenceCount, expected.stableReferenceCount, `${label}.stableReferenceCount`);
  }
  for (const cylinder of expected.cylinders ?? []) {
    const match = result.cylinders.some((actual) => Math.abs((actual.radius ?? 0) - cylinder.radius) <= 1e-3
      && actual.centroid.every((value, index) => Math.abs(value - cylinder.centroid[index]) <= 1e-3));
    assert.ok(match, `${label}: cylinder ${JSON.stringify(cylinder)} not in ${JSON.stringify(result.cylinders)}`);
  }
  return result;
}
export async function saveReopen(page, projectId, title, sketches, features) {
  const saved = (await saveFusionDocument(page, projectId)).document;
  await page.getByRole('button', { name: 'ASA CAD — на главную', exact: true }).click();
  await fusionLauncher(page).waitFor();
  await fusionLauncher(page).getByRole('button', { name: `Продолжить: ${title}`, exact: true }).click();
  await atFusionEditor(page, projectId, sketches);
  await waitReady(page, features);
  const reopened = (await savedFusionProject(page, projectId)).document;
  return { saved, reopened };
}
export async function undoTo(page, featureCount) {
  await page.locator('.live-quickbuttons [data-command-id="system.undo"]').click();
  await page.locator(`.cad-app[data-feature-count="${featureCount}"]`).waitFor();
}
export async function redoTo(page, featureCount) {
  await page.locator('.live-quickbuttons [data-command-id="system.redo"]').click();
  await waitReady(page, featureCount);
}
export async function assertExtrudeGuards(page, sketchId) {
  const panel = await openExtrude(page);
  const profile = panel.locator('[data-profile-id]');
  assert.equal(await profile.getAttribute('data-profile-id'), sketchId);
  assert.equal((await profile.textContent()).trim(), 'Эскиз 1');
  const distance = panel.getByRole('spinbutton', { name: 'Расстояние', exact: true });
  for (const bad of ['0', '-5']) {
    await distance.fill(bad);
    await page.waitForTimeout(80);
    assert.equal(await panel.locator('[role="alert"]').textContent(), 'Расстояние должно быть больше 0');
    assert.equal(await panel.locator('.live-commit').isEnabled(), false);
  }
  await panel.getByRole('button', { name: 'Отмена', exact: true }).click();
  await panel.waitFor({ state: 'detached' });
  assert.equal(await page.locator('.live-workarea').getAttribute('data-active-command'), '');
  const again = await openExtrude(page);
  const field = again.getByRole('spinbutton', { name: 'Расстояние', exact: true });
  await field.fill('10');
  await field.press('Escape');
  await again.waitFor({ state: 'detached' });
  assert.equal(await page.locator('.cad-app').getAttribute('data-feature-count'), '0');
}
export async function runExtrudeCase(page, projectId, opts) {
  const panel = await openExtrude(page);
  const direction = panel.getByRole('combobox', { name: 'Направление' });
  if (opts.via) await direction.selectOption(opts.via);
  await direction.selectOption(opts.direction);
  if (opts.via) assert.equal(await direction.inputValue(), opts.direction);
  await panel.getByRole('spinbutton', { name: 'Расстояние', exact: true }).fill(String(opts.distance ?? 10));
  await commitPanel(page, panel);
  await waitReady(page, 1);
  const doc = (await saveFusionDocument(page, projectId)).document;
  const feature = doc.features.at(-1);
  assert.equal(feature.type, 'extrude');
  assert.deepEqual(
    { distance: feature.parameters.distance, reverse: Boolean(feature.parameters.reverse), symmetric: Boolean(feature.parameters.symmetric) },
    { distance: opts.distance ?? 10, reverse: opts.reverse, symmetric: opts.symmetric },
  );
  assertMeasure(doc, { volume: opts.volume ?? 24000, bounds: opts.bounds, featureCount: 1, stableReferenceCount: 0 }, opts.label);
  assert.equal(await page.locator('[data-testid="cad-viewport"]').getAttribute('data-bounds'), opts.boundsText);
  if (opts.shot) await shot(page, opts.shot);
  return doc;
}
export async function assertCutGuards(page, cutSketchId, featureCount) {
  const cut = await openCutFromExtrude(page);
  assert.equal(await cut.locator('[data-profile-id]').getAttribute('data-profile-id'), cutSketchId);
  assert.equal((await cut.locator('[data-profile-id]').textContent()).trim(), 'Эскиз 2');
  assert.deepEqual(await cut.getByRole('combobox', { name: 'Протяжённость' }).locator('option').allTextContents(), ['Через всё', 'На глубину']);
  assert.equal(await cut.getByRole('combobox', { name: 'Протяжённость' }).inputValue(), 'through-all');
  await cut.getByRole('combobox', { name: 'Протяжённость' }).selectOption('blind');
  const depth = () => cut.getByRole('spinbutton', { name: 'Глубина', exact: true });
  for (const bad of ['0', '-3', '']) {
    await depth().fill(bad);
    await page.waitForTimeout(80);
    assert.equal(await cut.locator('[role="alert"]').textContent(), 'Глубина выреза должна быть больше 0');
    assert.equal(await cut.locator('.live-commit').isEnabled(), false);
  }
  await depth().fill('4');
  await depth().press('Escape');
  await cut.waitFor({ state: 'detached' });
  assert.equal(await page.locator('[data-timeline-feature]').count(), featureCount);
}
