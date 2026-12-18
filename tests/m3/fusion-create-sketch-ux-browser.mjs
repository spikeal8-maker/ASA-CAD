import assert from 'node:assert/strict';
import {
  assertNoPageErrors, createFusionPart, launchFusionBrowser, newFusionPage,
} from './FusionBrowserHarness.mjs';
import { rectangle } from './FusionMeasureHarness.mjs';
import {
  clickWorld, finishSketch, openExtrude, waitReady,
} from './fusion-solid-flow-support.mjs';

const base = process.env.ASA_CAD_SHELL_URL ?? 'http://127.0.0.1:8090/';
const CREATE = '.live-parameters[data-command="part.sketch.create"]';
const STAGE = '[data-testid="part-model-stage"]';

async function addRectangleSketch(page, count, width, height) {
  await page.locator('.live-top [data-command-id="part.sketch.create"]').click();
  await page.locator(CREATE).waitFor();
  await page.locator('.live-tree [data-plane-id="XY"]').click();
  await page.locator(`.cad-app[data-sketch-count="${count}"]`).waitFor();
  const id = await page.locator('.cad-app').getAttribute('data-active-sketch-id');
  assert.ok(id, `sketch ${count} id`);
  await page.locator('[data-testid="cad-sketch-overlay"][data-entity-count="0"]').waitFor();
  await rectangle(page, width, height);
  await finishSketch(page);
  return id;
}

const browser = await launchFusionBrowser();
try {
  const { page, errors } = await newFusionPage(browser);
  await page.goto(base, { waitUntil: 'networkidle' });
  await createFusionPart(page, 'Create sketch UX');

  // Immediate XY creation from the tree: no dialog, OK or footer.
  await page.locator('.live-top [data-command-id="part.sketch.create"]').click();
  const create = page.locator(CREATE);
  await create.waitFor();
  assert.equal(await create.locator('select, footer, .live-commit').count(), 0, 'create panel is hint only');
  assert.equal(await create.locator('.live-param-note').count(), 2, 'two create hints');
  await page.locator('.live-tree [data-plane-id="XY"]').click();
  await page.locator('.cad-app[data-sketch-count="1"]').waitFor();
  const sketch1 = await page.locator('.cad-app').getAttribute('data-active-sketch-id');
  assert.ok(sketch1, 'XY sketch created immediately');
  await create.waitFor({ state: 'detached' });
  await page.locator(`${STAGE}[data-sketch-support="XY"]`).waitFor();
  await rectangle(page, 60, 40);
  await finishSketch(page);

  // A later sketch exists, but selecting the earlier finished sketch must
  // survive document updates and feed Extrude instead of the latest sketch.
  const sketch2 = await addRectangleSketch(page, 2, 20, 20);
  assert.notEqual(sketch2, sketch1, 'two distinct sketches');
  await page.locator(`.tree-sketch-select[data-sketch-id="${sketch1}"]`).click();
  assert.equal(await page.locator('.tree-panel').getAttribute('data-selected-sketch-id'), sketch1);
  assert.ok((await page.locator(`${STAGE}[data-sketch-context="read-only"]`).getAttribute('class')).includes('fusion-readonly-sketch'));
  const extrude = await openExtrude(page);
  assert.equal(await extrude.locator('[data-profile-id]').getAttribute('data-profile-id'), sketch1, 'selected sketch feeds Extrude');
  await extrude.getByRole('spinbutton', { name: 'Расстояние', exact: true }).fill('10');
  await extrude.locator('.live-commit').click();
  await extrude.waitFor({ state: 'detached' });
  await waitReady(page, 1);
  assert.equal(await page.locator('.tree-panel').getAttribute('data-selected-sketch-id'), sketch1, 'selection survives feature document update');

  // With an existing body the selected finished sketch stays visible and
  // selectable, while renderModel remains attached to the stage.
  const selectedStage = (id) => page.locator(`${STAGE}[data-sketch-context="read-only"][data-sketch-id="${id}"]`);
  await selectedStage(sketch1).waitFor();
  assert.equal(await selectedStage(sketch1).getAttribute('data-model-empty'), 'false', 'body model remains visible');

  // Immediate face-pick creation on an existing body: no dialog or OK.
  await page.locator('.live-top [data-command-id="part.sketch.create"]').click();
  const facePanel = page.locator(CREATE);
  await facePanel.waitFor();
  assert.equal(await facePanel.locator('select, footer, .live-commit').count(), 0, 'face create panel is hint only');
  await page.locator('[data-testid="cad-viewport"][data-selection-mode="face"]').waitFor();
  await page.waitForTimeout(300);
  await clickWorld(page, [0, 0, 10]);
  await page.locator('.live-workarea[data-workspace="sketch"]').waitFor();
  await page.locator('.cad-app[data-sketch-count="3"]').waitFor();
  const sketch3 = await page.locator('.cad-app').getAttribute('data-active-sketch-id');
  assert.ok(sketch3 && sketch3 !== sketch1 && sketch3 !== sketch2, 'face sketch created immediately');
  assert.equal(await facePanel.count(), 0, 'face create closes without OK');
  await finishSketch(page);
  await waitReady(page, 1);
  assert.equal(await page.locator('.tree-panel').getAttribute('data-selected-sketch-id'), '', 'create clears prior selection');

  // Finished-sketch selection remains available with a body on desktop.
  await page.locator(`.tree-sketch-select[data-sketch-id="${sketch2}"]`).click();
  await selectedStage(sketch2).waitFor();
  assert.equal(await selectedStage(sketch2).getAttribute('data-model-empty'), 'false');
  await page.locator(`.tree-sketch-select[data-sketch-id="${sketch1}"]`).click();
  await selectedStage(sketch1).waitFor();

  // Narrow/mobile tree: no horizontal overflow, edit affordance inside the row
  // with 44px touch targets, and the icon enters editing for the selection.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(250);
  if (await page.locator('.live-tree').evaluate((node) => node.classList.contains('collapsed'))) {
    await page.locator('.live-tree > header button[aria-label="Развернуть обозреватель"]').click();
  }
  await page.locator('.live-tree-body').waitFor();
  await page.locator(`.tree-sketch-select[data-sketch-id="${sketch1}"]`).click();
  const edit = page.locator(`[data-sketch-edit-id="${sketch1}"]`);
  await edit.waitFor();
  assert.equal(await edit.getAttribute('title'), 'Редактировать эскиз (двойной щелчок)');
  const layout = await page.evaluate(() => {
    const row = document.querySelector('.tree-sketch-header.selected');
    const tree = document.querySelector('.live-tree-body');
    const button = row?.querySelector('.tree-sketch-edit');
    const select = row?.querySelector('.tree-sketch-select');
    const rr = row?.getBoundingClientRect(), br = button?.getBoundingClientRect(), sr = select?.getBoundingClientRect();
    return {
      overflow: document.documentElement.scrollWidth - innerWidth,
      treeOverflow: tree ? tree.scrollWidth - tree.clientWidth : NaN,
      edit: br ? [br.width, br.height] : null,
      selectHeight: sr?.height ?? 0,
      inside: !!(rr && br && br.left >= rr.left - 1 && br.right <= rr.right + 1 && br.top >= rr.top - 1 && br.bottom <= rr.bottom + 1),
      rowWidth: rr?.width ?? 0,
    };
  });
  assert.ok(layout.overflow <= 0, `page overflow ${layout.overflow}`);
  assert.ok(layout.treeOverflow <= 1, `tree overflow ${layout.treeOverflow}`);
  assert.ok(layout.rowWidth > 150, `row width ${layout.rowWidth}`);
  assert.ok(layout.edit && layout.edit[0] >= 43.5 && layout.edit[1] >= 43.5, `edit target ${layout.edit}`);
  assert.ok(layout.selectHeight >= 43.5, `select target ${layout.selectHeight}`);
  assert.equal(layout.inside, true, 'edit button stays inside sketch row');
  await edit.click();
  await page.locator('.live-workarea[data-workspace="sketch"]').waitFor();
  assert.equal(await page.locator('.cad-app').getAttribute('data-active-sketch-id'), sketch1, 'edit icon edits selected sketch');

  assertNoPageErrors(errors, 'create sketch UX');
  console.log('  ✓ Fusion create sketch UX');
} finally {
  await browser.close();
}
