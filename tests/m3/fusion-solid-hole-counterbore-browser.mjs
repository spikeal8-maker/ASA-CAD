import assert from 'node:assert/strict';
import path from 'node:path';
import { assertNoPageErrors, createFusionPart, launchFusionBrowser, newFusionPage, saveFusionDocument } from './FusionBrowserHarness.mjs';
import { makeXYRectangleSketch, runExtrudeCase, saveReopen } from './fusion-solid-flow-support.mjs';
import {
  PI, assertHoleMeasure, commitPanel, dismissWithEscape, drawWizardHole, fillHoleField, holeAlert, holeLocator,
  holePrimary, home, openCutPanel, openHoleWizard, outDir, plateBounds, prepareOut, setHoleKind, shot, waitReady,
} from './fusion-hole-variants-support.mjs';

const title = 'Fusion Hole Counterbore';
const B = plateBounds();
const expectedVolume = 24000 - 495 * PI;
const cylinders = [
  { radius: 6, centroid: [0, 0, 3.5], area: 2 * PI * 6 * 7 },
  { radius: 9, centroid: [0, 0, 8.5], area: 2 * PI * 9 * 3 },
];
let browser, page, errors, projectId, failure;
try {
  await prepareOut();
  browser = await launchFusionBrowser();
  ({ page, errors } = await newFusionPage(browser));
  await page.goto(home, { waitUntil: 'networkidle' });
  projectId = await createFusionPart(page, title);
  await makeXYRectangleSketch(page, 60, 40);
  await runExtrudeCase(page, projectId, {
    direction: 'forward', reverse: false, symmetric: false, bounds: B, boundsText: '-30,-20,0,30,20,10', label: 'counterbore-plate',
  });

  let hole = await openHoleWizard(page);
  await setHoleKind(hole, 'counterbore');
  await shot(page, 'counterbore-01-options.png');
  await dismissWithEscape(page);
  assert.equal(await page.locator('.cad-app').getAttribute('data-feature-count'), '1');
  assert.equal((await saveFusionDocument(page, projectId)).document.features.length, 1, 'Escape must not change the document');

  hole = await openHoleWizard(page);
  assert.equal(await hole.getAttribute('data-hole-kind'), 'simple', 'reopened wizard must reset hole type');
  assert.equal(await hole.getByRole('combobox', { name: 'Тип отверстия' }).inputValue(), 'simple');
  await setHoleKind(hole, 'counterbore');
  await hole.getByRole('button', { name: 'Закрыть мастер отверстия' }).click();
  await holeLocator(page).waitFor({ state: 'detached' });
  hole = await openHoleWizard(page);
  assert.equal(await hole.getAttribute('data-hole-kind'), 'simple', 'close must reset hole type');
  assert.equal((await saveFusionDocument(page, projectId)).document.features.length, 1, 'close must not change the document');
  await setHoleKind(hole, 'counterbore');
  const sketchId = await drawWizardHole(page, hole, 12);
  const primary = holePrimary(hole);

  await fillHoleField(hole, 'counterboreDiameter', 12);
  await holeAlert(hole).waitFor();
  assert.match(await holeAlert(hole).textContent(), /больше диаметра отверстия/);
  assert.equal(await primary.isDisabled(), true, 'counterbore diameter equal to hole must disable cut');
  await fillHoleField(hole, 'counterboreDiameter', 18);
  await holeAlert(hole).waitFor({ state: 'detached' });
  assert.equal(await primary.isEnabled(), true);

  await fillHoleField(hole, 'counterboreDepth', 0);
  assert.match(await holeAlert(hole).textContent(), /больше 0/);
  assert.equal(await primary.isDisabled(), true);
  await setHoleKind(hole, 'countersink');
  assert.equal(await holeAlert(hole).count(), 0, 'switching type must clear errors');
  await fillHoleField(hole, 'countersinkDiameter', 12);
  assert.equal(await primary.isDisabled(), true);
  await setHoleKind(hole, 'counterbore');
  assert.equal(await holeAlert(hole).count(), 0);
  assert.equal(await hole.locator('[data-hole-field="counterboreDiameter"]').inputValue(), '18');
  assert.equal(await hole.locator('[data-hole-field="counterboreDepth"]').inputValue(), '3');
  await shot(page, 'counterbore-02-valid-options.png');

  await fillHoleField(hole, 'counterboreDepth', 12);
  const cut = await openCutPanel(page, hole);
  const cutAlert = cut.locator('[role="alert"]');
  await cut.locator('.live-commit').click();
  await cutAlert.waitFor({ timeout: 60_000 });
  assert.match(await cutAlert.textContent(), /обратной стороны/);
  await waitReady(page, 1);
  assert.equal((await saveFusionDocument(page, projectId)).document.features.length, 1, 'failed depth must roll back');
  await shot(page, 'counterbore-03-depth-error.png');

  await fillHoleField(hole, 'counterboreDepth', 3);
  await cutAlert.waitFor({ state: 'detached' });
  assert.equal(await cut.locator('.live-commit').isEnabled(), true);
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
    hole: { kind: 'counterbore', diameter: 18, depth: 3 },
  });
  assert.ok(doc.sketches[1].support.startsWith('ref_'), 'hole sketch must use captured face StableRef');
  assertHoleMeasure(doc, { volume: expectedVolume, bounds: B, cylinders }, 'counterbore');
  assert.equal(await page.locator('[data-testid="cad-viewport"]').getAttribute('data-bounds'), '-30,-20,0,30,20,10');
  await shot(page, 'counterbore-04-complete.png');
  await primary.click();
  await holeLocator(page).waitFor({ state: 'detached' });

  await page.locator('.live-quickbuttons [data-command-id="system.undo"]').click();
  await page.locator('.cad-app[data-feature-count="1"]').waitFor();
  assert.equal((await saveFusionDocument(page, projectId)).document.features.length, 1);
  await page.locator('.live-quickbuttons [data-command-id="system.redo"]').click();
  await waitReady(page, 2);
  const redone = (await saveFusionDocument(page, projectId)).document;
  assert.deepEqual(redone.features[1].parameters.hole, { kind: 'counterbore', diameter: 18, depth: 3 });
  assertHoleMeasure(redone, { volume: expectedVolume, bounds: B, cylinders }, 'counterbore-redo');

  const { saved, reopened } = await saveReopen(page, projectId, title, 2, 2);
  assert.deepEqual(reopened, saved, 'Save/Continue reopened intent differs');
  assert.deepEqual(reopened.features[1].parameters.hole, { kind: 'counterbore', diameter: 18, depth: 3 });
  assertHoleMeasure(reopened, { volume: expectedVolume, bounds: B, cylinders }, 'counterbore-reopened');
  assert.equal(await page.locator('[data-testid="cad-viewport"]').getAttribute('data-bounds'), '-30,-20,0,30,20,10');
  await shot(page, 'counterbore-05-reopened.png');
  assertNoPageErrors(errors, 'Fusion counterbore hole');
  console.log('Fusion counterbore hole PASS', expectedVolume);
} catch (error) {
  failure = error;
  if (page) await page.screenshot({ path: path.join(outDir, 'failure-counterbore.png') }).catch(() => {});
} finally {
  await browser?.close().catch(() => {});
}
if (failure) throw failure;
