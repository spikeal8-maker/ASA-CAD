import assert from 'node:assert/strict';
import path from 'node:path';
import { assertNoPageErrors, createFusionPart, launchFusionBrowser, newFusionPage, saveFusionDocument } from './FusionBrowserHarness.mjs';
import {
  addTopCircleSketch, assertCutGuards, assertExtrudeGuards, assertMeasure, commitPanel, home, makeXYRectangleSketch,
  near, openCutFromExtrude, openExtrude, outDir, prepareOut, redoTo, runExtrudeCase, saveReopen, shot, undoTo, waitReady,
} from './fusion-solid-flow-support.mjs';
import {
  assertBlindDepthFailureRollsBack, assertCutPanelIsolationFromExtrudeError, runMultiFeatureOriginBlindCut, runOriginBlindCut,
} from './fusion-solid-cut-support.mjs';

const title = 'Fusion Solid Flow A';
const B = { minX: -30, minY: -20, minZ: 0, maxX: 30, maxY: 20, maxZ: 10 };
const plate = (minZ, maxZ) => ({ ...B, minZ, maxZ });
let browser, page, errors, projectId, failure;
const boundsText = (target) => target.locator('[data-testid="cad-viewport"]').getAttribute('data-bounds');
try {
  await prepareOut();
  browser = await launchFusionBrowser();
  ({ page, errors } = await newFusionPage(browser));
  await page.goto(home, { waitUntil: 'networkidle' });
  projectId = await createFusionPart(page, title);
  const sketchId = await makeXYRectangleSketch(page, 60, 40);

  // Extrude panel: real profile, validation, Cancel and Escape leave no body.
  await assertExtrudeGuards(page, sketchId);

  // Forward extrude 10: one history frame, exact B-Rep, Undo/Redo.
  const forward = await runExtrudeCase(page, projectId, {
    direction: 'forward', reverse: false, symmetric: false, bounds: B, boundsText: '-30,-20,0,30,20,10',
    label: 'forward', shot: '01-extrude-forward.png',
  });
  assert.equal(forward.features.length, 1);
  await undoTo(page, 0);
  assert.deepEqual((await saveFusionDocument(page, projectId)).document.features, []);
  await redoTo(page, 1);
  assert.deepEqual((await saveFusionDocument(page, projectId)).document.features, forward.features);

  // Symmetric extrude 10 occupies -5..5 along the profile normal.
  await undoTo(page, 0);
  await runExtrudeCase(page, projectId, {
    direction: 'symmetric', reverse: false, symmetric: true, bounds: plate(-5, 5), boundsText: '-30,-20,-5,30,20,5',
    label: 'symmetric', shot: '02-extrude-symmetric.png',
  });

  // Symmetric -> reverse must reach core payload/geometry (-10..0), not fall back to forward.
  await undoTo(page, 0);
  await runExtrudeCase(page, projectId, {
    via: 'symmetric', direction: 'reverse', reverse: true, symmetric: false, bounds: plate(-10, 0),
    boundsText: '-30,-20,-10,30,20,0', label: 'reverse', shot: '03-extrude-reverse.png',
  });

  // Forward 60x40x10 plate for Cut.
  await undoTo(page, 0);
  await runExtrudeCase(page, projectId, { direction: 'forward', reverse: false, symmetric: false, bounds: B, boundsText: '-30,-20,0,30,20,10', label: 'plate' });
  const cutSketchId = await addTopCircleSketch(page, 12);
  await assertCutPanelIsolationFromExtrudeError(page);
  await assertCutGuards(page, cutSketchId, 1);

  // Through-all Ø12 cut: exact 24000 - 360π volume, unchanged bounds, one undo frame.
  let cut = await openCutFromExtrude(page);
  assert.equal(await cut.getByRole('combobox', { name: 'Протяжённость' }).inputValue(), 'through-all');
  await commitPanel(page, cut);
  await waitReady(page, 2);
  let doc = (await saveFusionDocument(page, projectId)).document;
  assert.deepEqual({ type: doc.features[1].type, end: doc.features[1].parameters.end, sketchId: doc.features[1].parameters.sketchId },
    { type: 'cut-extrude', end: 'through-all', sketchId: cutSketchId });
  assertMeasure(doc, {
    volume: 24000 - Math.PI * 36 * 10, bounds: B, featureCount: 2, stableReferenceCount: 1,
    cylinders: [{ radius: 6, centroid: [0, 0, 5] }],
  }, 'through-cut');
  assert.equal(await boundsText(page), '-30,-20,0,30,20,10');
  await shot(page, '04-cut-through.png');
  await undoTo(page, 1);
  assertMeasure((await saveFusionDocument(page, projectId)).document, { volume: 24000, bounds: B, featureCount: 1 }, 'undo-cut');
  await redoTo(page, 2);
  assert.equal((await saveFusionDocument(page, projectId)).document.features[1].parameters.end, 'through-all');

  // Impossible blind depth 20 is rejected and rolled back without redo pollution; depth 4 builds a top-face pocket 6..10.
  await undoTo(page, 1);
  await assertBlindDepthFailureRollsBack(page, projectId, 'through-all');
  doc = (await saveFusionDocument(page, projectId)).document;
  assert.deepEqual({ end: doc.features[1].parameters.end, distance: doc.features[1].parameters.distance, anchor: doc.features[1].parameters.anchor },
    { end: 'blind', distance: 4, anchor: 'support' });
  assertMeasure(doc, {
    volume: 24000 - Math.PI * 36 * 4, bounds: B, featureCount: 2, stableReferenceCount: 1,
    cylinders: [{ radius: 6, centroid: [0, 0, 8] }],
  }, 'blind-cut');
  await shot(page, '05-cut-blind.png');
  await undoTo(page, 1);
  await redoTo(page, 2);
  assert.equal((await saveFusionDocument(page, projectId)).document.features[1].parameters.end, 'blind');
  const { saved, reopened } = await saveReopen(page, projectId, title, 2, 2);
  assert.deepEqual(reopened, saved, 'Save/Continue reopened intent differs');
  assert.equal(reopened.features.length, 2);
  assert.equal(reopened.features[1].parameters.end, 'blind');
  near(reopened.features[1].parameters.distance, 4, 'saved blind distance');
  assertMeasure(reopened, {
    volume: 24000 - Math.PI * 36 * 4, bounds: B, featureCount: 2, stableReferenceCount: 1,
    cylinders: [{ radius: 6, centroid: [0, 0, 8] }],
  }, 'reopened-blind');
  assert.equal(await boundsText(page), '-30,-20,0,30,20,10');
  await shot(page, '06-reopened.png');
  for (const plane of ['XY', 'YZ', 'XZ']) {
    await runOriginBlindCut(page, plane, `${title} ${plane}`);
  }
  for (const mode of ['reverse', 'symmetric']) {
    for (const plane of ['XY', 'YZ', 'XZ']) {
      await runOriginBlindCut(page, plane, `${title} ${plane} ${mode}`, mode);
    }
  }
  await runMultiFeatureOriginBlindCut(page, `${title} multi`);
  assertNoPageErrors(errors, 'Fusion solid extrude/cut');
  console.log('Fusion solid extrude/cut PASS');
} catch (error) {
  failure = error;
  if (page) await page.screenshot({ path: path.join(outDir, 'failure-extrude-cut.png') }).catch(() => {});
} finally {
  await browser?.close().catch(() => {});
}
if (failure) throw failure;
