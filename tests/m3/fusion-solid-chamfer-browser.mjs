import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { assertNoPageErrors, createFusionPart, launchFusionBrowser, newFusionPage, saveFusionDocument } from './FusionBrowserHarness.mjs';
import {
  addTopCircleSketch, assertMeasure, clickWorld, commitPanel, home, makeXYRectangleSketch, near, openCutFromExtrude,
  redoTo, runExtrudeCase, saveReopen, undoTo, waitReady,
} from './fusion-solid-flow-support.mjs';

const outDir = process.env.ASA_FUSION_CHAMFER_DIR ?? path.join(os.tmpdir(), 'opencode', 'fusion-chamfer');
async function shot(page, name) {
  assert.deepEqual(await page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]), [1920, 1080, 1], 'viewport must be 1920x1080');
  await mkdir(outDir, { recursive: true });
  await page.screenshot({ path: path.join(outDir, name) });
}

const title = 'Fusion Solid Chamfer Flow';
const B = { minX: -30, minY: -20, minZ: 0, maxX: 30, maxY: 20, maxZ: 10 };
const holeVolume = 24000 - Math.PI * 36 * 10;
const chamferVolume = holeVolume - 0.5 * 2 * 2 * 60;
let browser, page, errors, projectId, failure;
const boundsText = () => page.locator('[data-testid="cad-viewport"]').getAttribute('data-bounds');
try {
  await mkdir(outDir, { recursive: true });
  browser = await launchFusionBrowser();
  ({ page, errors } = await newFusionPage(browser));
  await page.goto(home, { waitUntil: 'networkidle' });
  projectId = await createFusionPart(page, title);
  await makeXYRectangleSketch(page, 60, 40);
  await runExtrudeCase(page, projectId, {
    direction: 'forward', reverse: false, symmetric: false, bounds: B, boundsText: '-30,-20,0,30,20,10', label: 'plate',
  });
  const chamferButton = page.locator('.live-top [data-native-command="FusionChamferCommand"]');
  assert.equal(await chamferButton.isEnabled(), true, 'Chamfer must be enabled after plain extrude');
  await addTopCircleSketch(page, 12);
  const cut = await openCutFromExtrude(page);
  await commitPanel(page, cut);
  await waitReady(page, 2);
  const baseline = (await saveFusionDocument(page, projectId)).document;

  assert.equal(await chamferButton.isEnabled(), true, 'Chamfer must still be enabled after through cut');
  await chamferButton.click();
  let chamfer = page.locator('.live-parameters[data-command="part.chamfer"]');
  await chamfer.waitFor();
  await page.locator('[data-testid="cad-viewport"][data-selection-mode="edge"]').waitFor();
  assert.equal(await chamfer.locator('.live-commit').isEnabled(), false, 'Chamfer needs a selected edge');
  assert.equal(await chamfer.getByRole('spinbutton', { name: 'Расстояние', exact: true }).inputValue(), '1');
  for (const bad of ['0', '-2']) {
    await chamfer.getByRole('spinbutton', { name: 'Расстояние', exact: true }).fill(bad);
    await page.waitForTimeout(80);
    assert.equal(await chamfer.locator('[role="alert"]').textContent(), 'Расстояние фаски должно быть больше 0');
    assert.equal(await chamfer.locator('.live-commit').isEnabled(), false);
  }
  await chamfer.getByRole('spinbutton', { name: 'Расстояние', exact: true }).fill('2');
  await clickWorld(page, [0, -20, 0]);
  await page.locator('.cad-app[data-selected-kind="edge"]').waitFor();
  const selectedPoint = (await page.locator('.cad-app').getAttribute('data-selected-point')).split(',').map(Number);
  await shot(page, '01-chamfer-edge.png');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.cad-app')?.getAttribute('data-selected-kind'));
  assert.equal(await chamfer.count(), 1, 'first Escape clears the edge pick, command stays active');
  await page.keyboard.press('Escape');
  await chamfer.waitFor({ state: 'detached' });

  await chamferButton.click();
  chamfer = page.locator('.live-parameters[data-command="part.chamfer"]');
  await chamfer.waitFor();
  await page.locator('[data-testid="cad-viewport"][data-selection-mode="edge"]').waitFor();
  await page.waitForTimeout(250);
  await clickWorld(page, [0, -20, 0]);
  await page.locator('.cad-app[data-selected-kind="edge"]').waitFor();
  await chamfer.getByRole('spinbutton', { name: 'Расстояние', exact: true }).fill('50');
  await chamfer.locator('.live-commit').click();
  await chamfer.locator('[role="alert"]').filter({ hasText: /Фаска не построена/ }).waitFor();
  await page.locator('.cad-app[data-feature-count="2"][data-recompute-status="clean"]').waitFor({ timeout: 120000 });
  let doc = (await saveFusionDocument(page, projectId)).document;
  assert.deepEqual(doc, baseline, 'failed chamfer must leave the document byte-identical');
  assert.equal(await page.locator('.live-quickbuttons [data-command-id="system.redo"]').isDisabled(), true, 'failed chamfer must leave Redo disabled');
  assert.equal(await page.locator('.live-quickbuttons [data-command-id="system.undo"]').isEnabled(), true, 'failed chamfer must keep prior undo enabled');
  await chamfer.getByRole('button', { name: 'Отмена', exact: true }).click();
  await chamfer.waitFor({ state: 'detached' });

  await chamferButton.click();
  chamfer = page.locator('.live-parameters[data-command="part.chamfer"]');
  await chamfer.waitFor();
  await page.locator('[data-testid="cad-viewport"][data-selection-mode="edge"]').waitFor();
  await page.waitForTimeout(250);
  await clickWorld(page, [0, -20, 0]);
  await page.locator('.cad-app[data-selected-kind="edge"]').waitFor();
  await chamfer.getByRole('spinbutton', { name: 'Расстояние', exact: true }).fill('2');
  await chamfer.locator('.live-commit').click();
  await chamfer.waitFor({ state: 'detached' });
  await waitReady(page, 3);
  doc = (await saveFusionDocument(page, projectId)).document;
  assert.deepEqual(doc.features.map((item) => item.type), ['extrude', 'cut-extrude', 'chamfer']);
  assert.equal(doc.features[2].name, 'Фаска 1');
  assert.equal(doc.features[2].parameters.distance, 2);
  assert.equal(doc.features[2].inputReferences.length, 1);
  assert.equal(doc.stableReferences.length, 2);
  const edgeRef = doc.stableReferences[1];
  assert.equal(edgeRef.semanticRole, 'chamfer-edge');
  assert.equal(edgeRef.locator.kind, 'edge');
  assert.equal(edgeRef.id, doc.features[2].inputReferences[0]);
  edgeRef.locator.mid.forEach((value, index) => near(value, selectedPoint[index], `chamfer ref mid[${index}]`, 0.25));
  assert.equal(await page.locator('[data-timeline-feature]').count(), 3);
  assertMeasure(doc, { volume: chamferVolume, bounds: B, featureCount: 3, stableReferenceCount: 2 }, 'chamfer');
  assert.equal(await boundsText(), '-30,-20,0,30,20,10');
  await shot(page, '02-chamfer-done.png');

  await undoTo(page, 2);
  assertMeasure((await saveFusionDocument(page, projectId)).document, { volume: holeVolume, bounds: B, featureCount: 2 }, 'chamfer-undo');
  await redoTo(page, 3);
  doc = (await saveFusionDocument(page, projectId)).document;
  assert.equal(doc.features[2].type, 'chamfer');
  assertMeasure(doc, { volume: chamferVolume, bounds: B, featureCount: 3, stableReferenceCount: 2 }, 'chamfer-redo');
  const { saved, reopened } = await saveReopen(page, projectId, title, 2, 3);
  assert.deepEqual(reopened, saved, 'Save/Continue reopened intent differs');
  assert.equal(reopened.features.length, 3);
  assert.equal(reopened.features[2].type, 'chamfer');
  assert.equal(reopened.features[2].parameters.distance, 2);
  assert.equal(reopened.stableReferences.length, 2);
  assertMeasure(reopened, { volume: chamferVolume, bounds: B, featureCount: 3, stableReferenceCount: 2 }, 'chamfer-reopened');
  assert.equal(await boundsText(), '-30,-20,0,30,20,10');
  await shot(page, '03-reopened.png');
  assertNoPageErrors(errors, 'Fusion chamfer');
  console.log('Fusion chamfer PASS');
} catch (error) {
  failure = error;
  if (page) {
    await mkdir(outDir, { recursive: true }).catch(() => {});
    await page.screenshot({ path: path.join(outDir, 'failure-chamfer.png') }).catch(() => {});
  }
} finally {
  await browser?.close().catch(() => {});
}
if (failure) throw failure;
