import assert from 'node:assert/strict';
import path from 'node:path';
import { assertNoPageErrors, createFusionPart, launchFusionBrowser, newFusionPage, saveFusionDocument } from './FusionBrowserHarness.mjs';
import { makeXYRectangleSketch, runExtrudeCase, saveReopen } from './fusion-solid-flow-support.mjs';
import {
  PI, assertHoleMeasure, commitPanel, drawWizardHole, fillHoleField, holeAlert, holeLocator, holePrimary, home,
  openCutPanel, openHoleWizard, outDir, plateBounds, prepareOut, setHoleKind, shot, waitReady,
} from './fusion-hole-variants-support.mjs';

const title = 'Fusion Hole Countersink';
const B = plateBounds();
const expectedVolume = 24000 - 423 * PI;
const cylinders = [{ radius: 6, centroid: [0, 0, 3.5], area: 2 * PI * 6 * 7 }];
const cones = [{ semiAngle: PI / 4, area: PI * 15 * Math.hypot(3, 3), centroidZMin: 7, centroidZMax: 10 }];
let browser, page, errors, projectId, failure;
try {
  await prepareOut();
  browser = await launchFusionBrowser();
  ({ page, errors } = await newFusionPage(browser));
  await page.goto(home, { waitUntil: 'networkidle' });
  projectId = await createFusionPart(page, title);
  await makeXYRectangleSketch(page, 60, 40);
  await runExtrudeCase(page, projectId, {
    direction: 'forward', reverse: false, symmetric: false, bounds: B, boundsText: '-30,-20,0,30,20,10', label: 'countersink-plate',
  });

  const hole = await openHoleWizard(page);
  await setHoleKind(hole, 'countersink');
  assert.equal(await hole.getByRole('combobox', { name: 'Тип отверстия' }).inputValue(), 'countersink');
  assert.equal(await hole.locator('[data-hole-field="countersinkDiameter"]').inputValue(), '18');
  assert.equal(await hole.locator('[data-hole-field="countersinkAngle"]').inputValue(), '90');
  const sketchId = await drawWizardHole(page, hole, 12);
  const primary = holePrimary(hole);

  await fillHoleField(hole, 'countersinkDiameter', 12);
  await holeAlert(hole).waitFor();
  assert.match(await holeAlert(hole).textContent(), /больше диаметра отверстия/);
  assert.equal(await primary.isDisabled(), true, 'countersink diameter equal to hole must disable cut');
  await fillHoleField(hole, 'countersinkDiameter', 18);
  await holeAlert(hole).waitFor({ state: 'detached' });

  for (const badAngle of [20, 175]) {
    await fillHoleField(hole, 'countersinkAngle', badAngle);
    assert.match(await holeAlert(hole).textContent(), /от 30° до 170°/);
    assert.equal(await primary.isDisabled(), true, `invalid countersink angle ${badAngle} must disable cut`);
  }
  await shot(page, 'countersink-01-angle-error.png');
  await fillHoleField(hole, 'countersinkAngle', 90);
  await holeAlert(hole).waitFor({ state: 'detached' });
  assert.equal(await primary.isEnabled(), true);
  assert.equal((await primary.textContent()).trim(), 'Вырезать с зенковкой');
  await shot(page, 'countersink-02-valid-options.png');

  const cut = await openCutPanel(page, hole);
  assert.equal(await cut.locator('[data-hole-variant="countersink"]').count(), 1);
  await commitPanel(page, cut);
  await waitReady(page, 2);
  await hole.locator('[data-hole-step="cut"].passed').waitFor();
  assert.equal((await primary.textContent()).trim(), 'Готово');
  const doc = (await saveFusionDocument(page, projectId)).document;
  const feature = doc.features[1];
  assert.deepEqual({
    type: feature.type, end: feature.parameters.end, anchor: feature.parameters.anchor,
    sketchId: feature.parameters.sketchId, hole: feature.parameters.hole,
  }, {
    type: 'cut-extrude', end: 'through-all', anchor: 'support', sketchId,
    hole: { kind: 'countersink', diameter: 18, angle: 90 },
  });
  assert.ok(doc.sketches[1].support.startsWith('ref_'), 'hole sketch must use captured face StableRef');
  assertHoleMeasure(doc, { volume: expectedVolume, bounds: B, cylinders, cones }, 'countersink');
  assert.equal(await page.locator('[data-testid="cad-viewport"]').getAttribute('data-bounds'), '-30,-20,0,30,20,10');
  await shot(page, 'countersink-03-complete.png');
  await primary.click();
  await holeLocator(page).waitFor({ state: 'detached' });

  await page.locator('.live-quickbuttons [data-command-id="system.undo"]').click();
  await page.locator('.cad-app[data-feature-count="1"]').waitFor();
  assert.equal((await saveFusionDocument(page, projectId)).document.features.length, 1);
  await page.locator('.live-quickbuttons [data-command-id="system.redo"]').click();
  await waitReady(page, 2);
  const redone = (await saveFusionDocument(page, projectId)).document;
  assert.deepEqual(redone.features[1].parameters.hole, { kind: 'countersink', diameter: 18, angle: 90 });
  assertHoleMeasure(redone, { volume: expectedVolume, bounds: B, cylinders, cones }, 'countersink-redo');

  const { saved, reopened } = await saveReopen(page, projectId, title, 2, 2);
  assert.deepEqual(reopened, saved, 'Save/Continue reopened intent differs');
  assert.deepEqual(reopened.features[1].parameters.hole, { kind: 'countersink', diameter: 18, angle: 90 });
  assertHoleMeasure(reopened, { volume: expectedVolume, bounds: B, cylinders, cones }, 'countersink-reopened');
  assert.equal(await page.locator('[data-testid="cad-viewport"]').getAttribute('data-bounds'), '-30,-20,0,30,20,10');
  await shot(page, 'countersink-04-reopened.png');
  assertNoPageErrors(errors, 'Fusion countersink hole');
  console.log('Fusion countersink hole PASS', expectedVolume);
} catch (error) {
  failure = error;
  if (page) await page.screenshot({ path: path.join(outDir, 'failure-countersink.png') }).catch(() => {});
} finally {
  await browser?.close().catch(() => {});
}
if (failure) throw failure;
