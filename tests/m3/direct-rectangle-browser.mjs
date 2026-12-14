import assert from 'node:assert/strict';
import {
  activateMobileTool,
  assertNoPageErrors,
  assertNoWasm,
  assertSketchOnlyWasm,
  createMobileXYSketch,
  createXYSketch,
  interactionBox,
  launchM3Browser,
  newDesktopPage,
  newTouchPage,
  openFixture,
  reopenFirstSketch,
  saveLocalDocument,
  shellUrl,
  squarePoint,
} from './M3BrowserHarness.mjs';
import { assertSavedRectangle, rectangleIntent, waitSolvedRectangle } from './DirectRectangleAssertions.mjs';

const browser = await launchM3Browser();

async function deterministicRectangleFixture() {
  const { page } = await openFixture(browser, 'rectangle', 4);
  try {
    await page.getByText('Fixture rectangle: прямоугольник 36×20 мм в XY', { exact: true }).waitFor();
    assert.equal(await page.locator('[data-testid="part-model-stage"]').getAttribute('data-sketch-support'), 'XY');
    await assertSketchOnlyWasm(page, 'Rectangle fixture');
  } finally {
    await page.close();
  }
  console.log('  ✓ /dev/part/rectangle deterministic review fixture');
}

async function desktopDirectRectangle() {
  const { page, errors } = await newDesktopPage(browser);
  try {
    await page.goto(new URL('cad/', shellUrl).href, { waitUntil: 'networkidle' });
    await createXYSketch(page);
    await assertNoWasm(page, 'empty Sketch');

    const rectangleButton = page.locator('[data-command-id="sketch.rectangle"]').first();
    assert.equal(await rectangleButton.isEnabled(), true, 'Rectangle action must be enabled in active Sketch');
    await rectangleButton.click();
    await page.locator('.k-content[data-panel-tab="params"]').waitFor();

    const { layer, box } = await interactionBox(page, 'rectangle', 'Rectangle');
    assert.equal(await layer.getAttribute('data-rectangle-phase'), 'awaiting-first');
    const first = squarePoint(box, 0.80, 0.30);
    const invalidSameX = squarePoint(box, 0.80, 0.70);
    const opposite = squarePoint(box, 0.20, 0.70);

    await page.mouse.click(first.x, first.y);
    await page.locator('[data-testid="cad-sketch-interaction"][data-rectangle-phase="awaiting-opposite"]').waitFor();
    assert.equal(await page.locator('[data-testid="cad-sketch-overlay"]').getAttribute('data-entity-count'), '0', 'Rectangle first corner mutated persisted Sketch');

    await page.mouse.move(invalidSameX.x, invalidSameX.y);
    await page.mouse.click(invalidSameX.x, invalidSameX.y);
    await page.getByText('Ширина и высота прямоугольника должны быть больше нуля', { exact: true }).waitFor();
    assert.equal(await layer.getAttribute('data-rectangle-phase'), 'awaiting-opposite', 'invalid opposite corner must keep Rectangle tool active');
    assert.equal(await page.locator('[data-testid="cad-sketch-overlay"]').getAttribute('data-entity-count'), '0', 'invalid Rectangle committed geometry');

    await page.mouse.move(opposite.x, opposite.y);
    const ghostEdges = page.locator('[data-testid="sketch-rectangle-ghost-edge"]');
    await ghostEdges.first().waitFor({ state: 'attached' });
    assert.equal(await ghostEdges.count(), 4, 'Rectangle preview must be exactly four transient edges');
    assert.equal(await page.locator('[data-testid="cad-sketch-overlay"]').getAttribute('data-entity-count'), '0', 'Rectangle ghost mutated persisted Sketch');

    await page.mouse.click(opposite.x, opposite.y);
    await page.getByText(/Прямоугольник 60(?:\.0)?×40(?:\.0)? мм создан/).waitFor();
    await page.locator('[data-testid="cad-sketch-interaction"]').waitFor({ state: 'detached' });
    const originalBounds = await waitSolvedRectangle(page, [60, 40]);
    await assertSketchOnlyWasm(page, 'direct Rectangle');
    const original = rectangleIntent(await saveLocalDocument(page));
    assert.equal(original.kind, 'part');
    assert.equal(original.sketches[0].support, 'XY');

    await page.locator('[data-command-id="system.undo"]').click();
    const undone = page.locator('[data-testid="cad-sketch-overlay"][data-entity-count="0"]');
    await undone.waitFor();
    const undoEntityCount = Number(await undone.getAttribute('data-entity-count'));
    const empty = await saveLocalDocument(page);
    assert.deepEqual(empty.constraints, [], 'one Undo must remove all rectangle constraints');
    assert.deepEqual(empty.sketches[0].constraintIds, []);
    await page.locator('[data-command-id="system.redo"]').click();
    const redoneBounds = await waitSolvedRectangle(page, [60, 40]);

    const document = await saveLocalDocument(page);
    const redone = rectangleIntent(document);
    assert.deepEqual(redone, original, 'Undo/Redo changed Rectangle intent/IDs');
    assertSavedRectangle(document);

    await reopenFirstSketch(page, 4);
    const reopenedBounds = await waitSolvedRectangle(page, [60, 40]);
    const reopened = rectangleIntent(await saveLocalDocument(page));
    assert.deepEqual(reopened, original, 'Save/Open changed Rectangle intent/IDs');
    assertNoPageErrors(errors, 'desktop direct Rectangle');
    const solvedBounds = { original: originalBounds, redone: redoneBounds, reopened: reopenedBounds };
    const { id: sketchId, support, entities } = original.sketches[0];
    for (const [phase, view] of Object.entries(solvedBounds)) {
      assert.deepEqual(view.identity, { sketchId, support, entityIds: entities.map((entity) => entity.id).sort() }, phase + ' live identity');
    }
    console.log('RECTANGLE_ACCEPTANCE ' + JSON.stringify({
      expected: { width: 60, height: 40, support: 'XY' }, original, redone, reopened,
      undoEntityCount, redoEntityCount: redoneBounds.entityCount, reopenedEntityCount: reopenedBounds.entityCount, solvedBounds,
    }));
  } finally {
    await page.close();
  }
  console.log('  ✓ desktop Rectangle: first/opposite -> four-edge ghost -> normalized one mutation -> solver -> undo/redo -> save/reopen');
}

async function touchDirectRectangle() {
  const { context, page, errors } = await newTouchPage(browser);
  try {
    await page.goto(new URL('cad/', shellUrl).href, { waitUntil: 'networkidle' });
    await createMobileXYSketch(page);
    await activateMobileTool(page, 'sketch.rectangle', 'Rectangle');

    const { box } = await interactionBox(page, 'rectangle', 'Rectangle');
    const first = squarePoint(box, 0.35, 0.38);
    const opposite = squarePoint(box, 0.65, 0.62);
    await page.touchscreen.tap(first.x, first.y);
    await page.locator('[data-testid="cad-sketch-interaction"][data-rectangle-phase="awaiting-opposite"]').waitFor();
    await page.touchscreen.tap(opposite.x, opposite.y);
    await waitSolvedRectangle(page);

    assertNoPageErrors(errors, 'touch direct Rectangle');
    console.log('  ✓ touch Rectangle: shared two-tap surface commits one normalized Rectangle without desktop DOM delegation');
  } finally {
    await context.close();
  }
}

try {
  console.log('\nASA-CAD M3.5 direct Rectangle browser');
  await deterministicRectangleFixture();
  await desktopDirectRectangle();
  await touchDirectRectangle();
  console.log('ASA-CAD M3.5 direct Rectangle browser PASS\n');
} finally {
  await browser.close();
}
