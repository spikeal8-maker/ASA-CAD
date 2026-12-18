import assert from 'node:assert/strict';
import path from 'node:path';
import { assertNoPageErrors, createFusionPart, launchFusionBrowser, newFusionPage, saveFusionDocument } from './FusionBrowserHarness.mjs';
import {
  addTopCircleSketch, assertMeasure, clickWorld, commitPanel, home, makeXYRectangleSketch, near, openCutFromExtrude,
  outDir, prepareOut, redoTo, runExtrudeCase, saveReopen, shot, undoTo, waitReady,
} from './fusion-solid-flow-support.mjs';

const title = 'Fusion Solid Fillet Flow';
const B = { minX: -30, minY: -20, minZ: 0, maxX: 30, maxY: 20, maxZ: 10 };
const holeVolume = 24000 - Math.PI * 36 * 10;
const filletVolume = holeVolume - 60 * (1 - Math.PI / 4);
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
  await addTopCircleSketch(page, 12);
  let cut = await openCutFromExtrude(page);
  await commitPanel(page, cut);
  await waitReady(page, 2);

  // Fillet: edge selection in 3D, numeric validation, cancel, real B-Rep, undo/redo, reopen.
  const filletButton = page.locator('.live-top [data-native-command="FusionFilletEdgesCommand"]');
  assert.equal(await filletButton.isEnabled(), true, 'Fillet must be enabled after through cut');
  await filletButton.click();
  let fillet = page.locator('.live-parameters[data-command="part.fillet"]');
  await fillet.waitFor();
  await page.locator('[data-testid="cad-viewport"][data-selection-mode="edge"]').waitFor();
  assert.equal(await fillet.locator('.live-commit').isEnabled(), false, 'Fillet needs a selected edge');
  assert.equal(await fillet.getByRole('spinbutton', { name: 'Радиус', exact: true }).inputValue(), '1');
  for (const bad of ['0', '-2']) {
    await fillet.getByRole('spinbutton', { name: 'Радиус', exact: true }).fill(bad);
    await page.waitForTimeout(80);
    assert.equal(await fillet.locator('[role="alert"]').textContent(), 'Радиус скругления должен быть больше 0');
    assert.equal(await fillet.locator('.live-commit').isEnabled(), false);
  }
  await fillet.getByRole('spinbutton', { name: 'Радиус', exact: true }).fill('1');
  await clickWorld(page, [0, -20, 0]);
  await page.locator('.cad-app[data-selected-kind="edge"]').waitFor();
  const selectedPoint = (await page.locator('.cad-app').getAttribute('data-selected-point')).split(',').map(Number);
  await shot(page, '01-fillet-edge.png');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.cad-app')?.getAttribute('data-selected-kind'));
  assert.equal(await fillet.count(), 1, 'first Escape clears the edge pick, command stays active');
  await page.keyboard.press('Escape');
  await fillet.waitFor({ state: 'detached' });
  assert.equal((await saveFusionDocument(page, projectId)).document.features.length, 2);

  await filletButton.click();
  fillet = page.locator('.live-parameters[data-command="part.fillet"]');
  await fillet.waitFor();
  await page.locator('[data-testid="cad-viewport"][data-selection-mode="edge"]').waitFor();
  await page.waitForTimeout(250);
  await clickWorld(page, [0, -20, 0]);
  await page.locator('.cad-app[data-selected-kind="edge"]').waitFor();
  await fillet.locator('.live-commit').click();
  await fillet.waitFor({ state: 'detached' });
  await waitReady(page, 3);
  let doc = (await saveFusionDocument(page, projectId)).document;
  assert.deepEqual(doc.features.map((item) => item.type), ['extrude', 'cut-extrude', 'fillet']);
  assert.equal(doc.features[2].parameters.radius, 1);
  assert.equal(doc.features[2].inputReferences.length, 1);
  assert.equal(doc.stableReferences.length, 2);
  const edgeRef = doc.stableReferences[1];
  assert.equal(edgeRef.semanticRole, 'fillet-edge');
  assert.equal(edgeRef.locator.kind, 'edge');
  assert.equal(edgeRef.id, doc.features[2].inputReferences[0]);
  edgeRef.locator.mid.forEach((value, index) => near(value, selectedPoint[index], `fillet ref mid[${index}]`, 0.25));
  assertMeasure(doc, { volume: filletVolume, bounds: B, featureCount: 3, stableReferenceCount: 2 }, 'fillet');
  assert.equal(await boundsText(), '-30,-20,0,30,20,10');
  await shot(page, '02-fillet-done.png');

  await undoTo(page, 2);
  assertMeasure((await saveFusionDocument(page, projectId)).document, { volume: holeVolume, bounds: B, featureCount: 2 }, 'fillet-undo');
  await redoTo(page, 3);
  doc = (await saveFusionDocument(page, projectId)).document;
  assert.equal(doc.features[2].type, 'fillet');
  assertMeasure(doc, { volume: filletVolume, bounds: B, featureCount: 3, stableReferenceCount: 2 }, 'fillet-redo');
  const { saved, reopened } = await saveReopen(page, projectId, title, 2, 3);
  assert.deepEqual(reopened, saved, 'Save/Continue reopened intent differs');
  assert.equal(reopened.features.length, 3);
  assert.equal(reopened.features[2].type, 'fillet');
  assert.equal(reopened.stableReferences.length, 2);
  assertMeasure(reopened, { volume: filletVolume, bounds: B, featureCount: 3, stableReferenceCount: 2 }, 'fillet-reopened');
  assert.equal(await boundsText(), '-30,-20,0,30,20,10');
  await shot(page, '03-reopened.png');
  assertNoPageErrors(errors, 'Fusion fillet');
  console.log('Fusion fillet PASS');
} catch (error) {
  failure = error;
  if (page) await page.screenshot({ path: path.join(outDir, 'failure-fillet.png') }).catch(() => {});
} finally {
  await browser?.close().catch(() => {});
}
if (failure) throw failure;
