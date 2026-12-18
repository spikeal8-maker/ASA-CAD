import assert from 'node:assert/strict';
import { createFusionPart, fusionLauncher, saveFusionDocument } from './FusionBrowserHarness.mjs';
import { waitSolvedOverlay } from './M3BrowserHarness.mjs';
import {
  assertMeasure, commitPanel, finishSketch, makeXYRectangleSketch, openCutFromExtrude, openExtrude,
  runExtrudeCase, undoTo, waitReady,
} from './fusion-solid-flow-support.mjs';

export async function assertCutPanelIsolationFromExtrudeError(page) {
  const panel = await openExtrude(page);
  await panel.getByRole('spinbutton', { name: 'Расстояние', exact: true }).fill('0');
  await page.waitForTimeout(80);
  assert.equal(await panel.locator('[role="alert"]').textContent(), 'Расстояние должно быть больше 0');
  await panel.getByRole('combobox', { name: 'Операция' }).selectOption('cut');
  const cut = page.locator('.live-parameters[data-command="part.cutExtrude"]');
  await cut.waitFor();
  assert.equal(await cut.locator('[role="alert"]').count(), 0, 'cut must not inherit extrude distance error');
  assert.equal(await cut.locator('.live-commit').isEnabled(), true, 'valid cut must stay committable');
  await cut.getByRole('button', { name: 'Отмена', exact: true }).click();
  await cut.waitFor({ state: 'detached' });
  assert.equal(await page.locator('[data-timeline-feature]').count(), 1);
}

export async function assertBlindDepthFailureRollsBack(page, projectId, priorRedoEnd) {
  const cut = await openCutFromExtrude(page);
  await cut.getByRole('combobox', { name: 'Протяжённость' }).selectOption('blind');
  const depth = cut.getByRole('spinbutton', { name: 'Глубина', exact: true });
  await depth.fill('20');
  await cut.locator('.live-commit').click();
  const alert = cut.locator('[role="alert"]');
  await alert.waitFor({ timeout: 60_000 });
  assert.match(await alert.textContent(), /обратной стороны/, 'impossible blind depth must be rejected');
  assert.equal(await cut.locator('.live-commit').isEnabled(), false, 'failed cut must remain blocked until depth changes');
  await waitReady(page, 1);
  assert.equal(await page.locator('.live-quickbuttons [data-command-id="system.undo"]').isEnabled(), true, 'prior history must stay intact');
  assert.match(await page.locator('.live-status').textContent(), /обратной стороны/);
  const saved = (await saveFusionDocument(page, projectId)).document;
  assert.deepEqual(saved.features.map((feature) => feature.type), ['extrude'], 'failed cut must not stay in document');
  const redo = page.locator('.live-quickbuttons [data-command-id="system.redo"]');
  if (priorRedoEnd) {
    assert.equal(await redo.isEnabled(), true, 'prior redo entry must survive rollback');
    await redo.click();
    await waitReady(page, 2);
    const redone = (await saveFusionDocument(page, projectId)).document;
    assert.equal(redone.features[1].parameters.end, priorRedoEnd, 'failed cut must not replace prior redo entry');
    await undoTo(page, 1);
  } else {
    assert.equal(await redo.isEnabled(), false, 'failed cut must not pollute redo');
  }
  await depth.fill('4');
  await alert.waitFor({ state: 'detached' });
  assert.equal(await cut.locator('.live-commit').isEnabled(), true, 'editing depth must clear the runtime error');
  await commitPanel(page, cut);
  await waitReady(page, 2);
}

async function ensureLauncher(page) {
  if (await page.locator('.live-top').count()) {
    await page.getByRole('button', { name: 'ASA CAD — на главную', exact: true }).click();
    await fusionLauncher(page).waitFor();
  }
}

async function openOriginSketch(page, plane) {
  await page.locator('.live-top [data-command-id="part.sketch.create"]').click();
  const panel = page.locator('.live-parameters[data-command="part.sketch.create"]');
  await panel.waitFor();
  await page.locator('[data-testid="cad-viewport"][data-selection-mode="face"]').waitFor();
  await page.locator(`.live-tree [data-plane-id="${plane}"]`).click();
  const planeSelect = panel.getByRole('combobox', { name: 'Плоскость эскиза' });
  await planeSelect.waitFor();
  assert.equal(await planeSelect.inputValue(), plane);
  await panel.locator('.live-commit').click();
  await page.locator('.live-workarea[data-workspace="sketch"]').waitFor();
  const sketchId = await page.locator('.cad-app').getAttribute('data-active-sketch-id');
  await page.waitForTimeout(250);
  return sketchId;
}

async function circleCenterScreen(page) {
  return page.evaluate(() => {
    const ctm = document.querySelector('[data-sketch-layer="grid"] > g')?.getScreenCTM();
    if (!ctm) throw new Error('Missing Sketch CTM');
    const point = new DOMPoint(0, 0).matrixTransform(ctm);
    return [point.x, point.y];
  });
}

async function addOriginCircleSketch(page, plane) {
  const sketchId = await openOriginSketch(page, plane);
  await page.locator('.live-sketch-ribbon [data-native-command="CircleCenterRadius"][data-command-id="sketch.circle"]').click();
  const circle = page.locator('.live-parameters[data-command="sketch.circle"]');
  await circle.waitFor();
  await page.locator('[data-testid="cad-sketch-interaction"][data-tool="circle"]').waitFor();
  await page.mouse.click(...(await circleCenterScreen(page)));
  await circle.getByLabel(/^Диаметр/).fill('12');
  await page.keyboard.press('Enter');
  await circle.waitFor({ state: 'detached' });
  await waitSolvedOverlay(page, 1, `${plane} origin circle`);
  await finishSketch(page);
  await page.waitForTimeout(400);
  return sketchId;
}

const PLANES = {
  XY: {
    normal: [0, 0, 1],
    bounds: (mode) => ({ minX: -30, minY: -20, maxX: 30, maxY: 20,
      minZ: mode === 'symmetric' ? -5 : mode === 'reverse' ? -10 : 0,
      maxZ: mode === 'symmetric' ? 5 : mode === 'reverse' ? 0 : 10 }),
  },
  YZ: {
    normal: [1, 0, 0],
    bounds: (mode) => ({ minY: -30, maxY: 30, minZ: -20, maxZ: 20,
      minX: mode === 'symmetric' ? -5 : mode === 'reverse' ? -10 : 0,
      maxX: mode === 'symmetric' ? 5 : mode === 'reverse' ? 0 : 10 }),
  },
  XZ: {
    normal: [0, -1, 0],
    bounds: (mode) => ({ minX: -30, maxX: 30, minZ: -20, maxZ: 20,
      minY: mode === 'symmetric' ? -5 : mode === 'reverse' ? 0 : -10,
      maxY: mode === 'symmetric' ? 5 : mode === 'reverse' ? 10 : 0 }),
  },
};

const boundsText = (b) => [b.minX, b.minY, b.minZ, b.maxX, b.maxY, b.maxZ].join(',');

export async function runOriginBlindCut(page, plane, title, mode = 'forward') {
  await ensureLauncher(page);
  const planeConfig = PLANES[plane];
  const bounds = planeConfig.bounds(mode);
  const projectId = await createFusionPart(page, title);
  await makeXYRectangleSketch(page, 60, 40, plane);
  await runExtrudeCase(page, projectId, {
    direction: mode, reverse: mode === 'reverse', symmetric: mode === 'symmetric',
    bounds, boundsText: boundsText(bounds), label: `${plane}-${mode}-plate`,
  });
  const sketchId = await addOriginCircleSketch(page, plane);
  const cut = await openCutFromExtrude(page);
  await cut.getByRole('combobox', { name: 'Протяжённость' }).selectOption('blind');
  await cut.getByRole('spinbutton', { name: 'Глубина', exact: true }).fill('4');
  await commitPanel(page, cut);
  await waitReady(page, 2);
  const doc = (await saveFusionDocument(page, projectId)).document;
  const feature = doc.features.at(-1);
  assert.equal(doc.features.length, 2);
  assert.equal(feature.type, 'cut-extrude');
  assert.equal(feature.parameters.end, 'blind');
  assert.equal(feature.parameters.distance, 4);
  assert.equal(feature.parameters.anchor, 'profile');
  assert.equal('entrySide' in feature.parameters, false);
  assert.equal(feature.parameters.sketchId, sketchId);
  const sign = mode === 'reverse' ? -1 : 1;
  const centroid = planeConfig.normal.map((value) => value * 2 * sign);
  assertMeasure(doc, {
    volume: 24000 - Math.PI * 36 * 4, bounds, featureCount: 2, stableReferenceCount: 0,
    cylinders: [{ radius: 6, centroid }],
  }, `origin-${plane}-${mode}`);
  return { projectId, doc };
}

export async function runMultiFeatureOriginBlindCut(page, title) {
  await ensureLauncher(page);
  const projectId = await createFusionPart(page, title);
  await makeXYRectangleSketch(page, 60, 40);
  const base = { minX: -30, minY: -20, minZ: 0, maxX: 30, maxY: 20, maxZ: 10 };
  await runExtrudeCase(page, projectId, {
    direction: 'forward', reverse: false, symmetric: false, bounds: base, boundsText: boundsText(base), label: 'multi-base',
  });
  const second = await openExtrude(page);
  await second.getByRole('combobox', { name: 'Направление' }).selectOption('symmetric');
  await second.getByRole('spinbutton', { name: 'Расстояние', exact: true }).fill('10');
  await commitPanel(page, second);
  await waitReady(page, 2);
  await addOriginCircleSketch(page, 'XY');
  const cut = await openCutFromExtrude(page);
  await cut.getByRole('combobox', { name: 'Протяжённость' }).selectOption('blind');
  await cut.getByRole('spinbutton', { name: 'Глубина', exact: true }).fill('4');
  await commitPanel(page, cut);
  await waitReady(page, 3);
  const doc = (await saveFusionDocument(page, projectId)).document;
  const feature = doc.features.at(-1);
  assert.equal(doc.features.length, 3);
  assert.equal(feature.parameters.anchor, 'profile');
  assert.deepEqual(doc.features.map((item) => item.type), ['extrude', 'extrude', 'cut-extrude']);
  assertMeasure(doc, {
    volume: 36000 - Math.PI * 36 * 4,
    bounds: { minX: -30, minY: -20, minZ: -5, maxX: 30, maxY: 20, maxZ: 10 },
    featureCount: 3, stableReferenceCount: 0,
    cylinders: [{ radius: 6, centroid: [0, 0, 2] }],
  }, 'origin-XY-multi');
  return { projectId, doc };
}
