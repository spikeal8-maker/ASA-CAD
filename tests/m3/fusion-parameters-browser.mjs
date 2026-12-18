import assert from 'node:assert/strict';
import {
  assertNoPageErrors, atFusionEditor, createFusionPart, fusionLauncher, launchFusionBrowser, newFusionPage,
} from './FusionBrowserHarness.mjs';
import {
  active, assertMeasure, closeParameters, finishExtrude, home, openParameters, panel, prepareOut,
  rectangleSketchWithDimensions, saved, shot, waitClean,
} from './fusion-parameters-support.mjs';

const eq = assert.deepEqual, ok = assert.ok;
const BOUNDS = { minX: -30, minY: -20, minZ: 0, maxX: 30, maxY: 20, maxZ: 10 };
const WIDE = { minX: -40, minY: -20, minZ: 0, maxX: 40, maxY: 20, maxZ: 10 };
prepareOut();
const browser = await launchFusionBrowser();
try {
  const { page, errors } = await newFusionPage(browser);
  await page.goto(home, { waitUntil: 'networkidle' });
  const title = 'Fusion Parameters Plate';
  const id = await createFusionPart(page, title);
  const emptyDoc = await saved(page, id);

  // Honest empty state in solid workspace; Esc/close leave the document untouched.
  await openParameters(page, 'solid', 'ribbon');
  eq(await panel(page).getAttribute('data-parameters-count'), '0');
  ok(await panel(page).locator('[data-parameters-empty="true"]').isVisible());
  assert.match(await panel(page).locator('[data-parameters-empty]').innerText(), /нет управляющих размеров/);
  ok(await panel(page).locator('[data-parameters-apply]').isDisabled());
  await shot(page, '01-parameters-empty-solid.png');
  await closeParameters(page, 'escape');
  eq(await saved(page, id), emptyDoc, 'Escape without commit must not change the document');
  await openParameters(page, 'solid', 'search');
  await closeParameters(page, 'close');

  // Real XY rectangle 60x40 with driving width/height dimensions; sketch workspace dialog.
  await rectangleSketchWithDimensions(page);
  const sketchDoc = await saved(page, id);
  eq(sketchDoc.dimensions.map(d => [d.type, d.value, d.driving]), [['horizontal', 60, true], ['vertical', 40, true]]);
  await openParameters(page, 'sketch', 'ribbon');
  eq(await panel(page).getAttribute('data-parameters-workspace'), 'sketch');
  eq(await panel(page).locator('[data-parameter-group]').count(), 1);
  assert.match(await panel(page).locator('[data-parameter-group] h4').innerText(), /Эскиз 1/);
  const rows = panel(page).locator('[data-parameter-row]');
  eq(await rows.count(), 2);
  eq(await rows.evaluateAll(nodes => nodes.map(node => [
    node.getAttribute('data-parameter-type'), node.getAttribute('data-parameter-label'),
    node.getAttribute('data-parameter-unit'), node.querySelector('input')?.value,
    node.querySelector('input')?.getAttribute('aria-label'),
  ])), [
    ['horizontal', 'd1', 'мм', '60', 'Значение: d1 (Эскиз 1)'],
    ['vertical', 'd2', 'мм', '40', 'Значение: d2 (Эскиз 1)'],
  ]);
  await shot(page, '02-parameters-sketch.png');
  await closeParameters(page, 'cancel');
  eq(await saved(page, id), sketchDoc, 'Cancel in sketch must not change the document');

  // Finish + extrude 10: real B-Rep body with exact 24000 mm3 volume.
  await finishExtrude(page, 10);
  await waitClean(page, 1);
  const base = await saved(page, id);
  assertMeasure(base, { volume: 24000, bounds: BOUNDS, featureCount: 1 }, 'base-24000');

  // Solid workspace dialog: real rows, invalid drafts show errors and change nothing.
  await openParameters(page, 'solid', 'search');
  eq(await panel(page).getAttribute('data-parameters-workspace'), 'solid');
  const width = panel(page).locator('[data-parameter-type="horizontal"] input');
  const height = panel(page).locator('[data-parameter-type="vertical"] input');
  eq([await width.inputValue(), await height.inputValue()], ['60', '40']);
  ok((await panel(page).innerText()).includes('Горизонтальный размер'));
  ok((await panel(page).innerText()).includes('Вертикальный размер'));
  await shot(page, '03-parameters-solid.png');
  for (const bad of ['0', '-5', '', 'abc']) {
    await width.fill(bad);
    const alert = panel(page).locator('[data-parameters-error]');
    await alert.waitFor();
    ok(await panel(page).locator('[data-parameters-ok]').isDisabled(), `OK must be disabled for "${bad}"`);
    ok(await panel(page).locator('[data-parameters-apply]').isDisabled(), `Apply must be disabled for "${bad}"`);
    eq(await width.getAttribute('aria-invalid'), 'true');
    ok((await alert.innerText()).trim().length > 0);
  }
  await width.fill('60');
  ok(await panel(page).locator('[data-parameters-ok]').isEnabled());
  eq(await saved(page, id), base, 'invalid inputs must never mutate the document');
  await width.fill('75');
  await closeParameters(page, 'cancel');
  eq(await saved(page, id), base, 'Cancel after a draft must not change the document');
  await openParameters(page, 'solid', 'ribbon');
  await width.fill('75');
  await closeParameters(page, 'escape');
  eq(await saved(page, id), base, 'Escape after a draft must not change the document');

  // Edit width 60 -> 80 via decimal comma + Enter: solver rebuild 24000 -> 32000, one Undo frame.
  await openParameters(page, 'solid', 'search');
  await width.fill('80,0');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('[data-parameter-type="horizontal"] input')?.value === '80');
  await waitClean(page, 1);
  ok((await active(page)).cad, 'focus must return to .cad-app after commit');
  const edited = await saved(page, id);
  eq(edited.dimensions.map(d => [d.type, d.value]), [['horizontal', 80], ['vertical', 40]]);
  assertMeasure(edited, { volume: 32000, bounds: WIDE, featureCount: 1 }, 'edited-32000');
  await shot(page, '04-parameters-edited-80.png');

  await page.keyboard.press('Control+z');
  await page.waitForFunction(() => document.querySelector('[data-parameter-type="horizontal"] input')?.value === '60');
  await waitClean(page, 1);
  const undone = await saved(page, id);
  eq(undone.dimensions.map(d => [d.type, d.value]), [['horizontal', 60], ['vertical', 40]]);
  assertMeasure(undone, { volume: 24000, bounds: BOUNDS, featureCount: 1 }, 'undo-24000');
  await page.keyboard.press('Control+y');
  await page.waitForFunction(() => document.querySelector('[data-parameter-type="horizontal"] input')?.value === '80');
  await waitClean(page, 1);
  const redone = await saved(page, id);
  eq(redone, edited, 'Redo must restore the exact edited document');
  assertMeasure(redone, { volume: 32000, bounds: WIDE, featureCount: 1 }, 'redo-32000');
  await closeParameters(page, 'ok');

  // Save / home / Continue / reopen: exact document and live dialog values 80 / 40.
  const finalDoc = await saved(page, id);
  eq(finalDoc, edited);
  await page.locator('.live-quickbar .live-brand').click();
  await fusionLauncher(page).waitFor();
  await fusionLauncher(page).getByRole('button', { name: `Продолжить: ${title}`, exact: true }).click();
  await atFusionEditor(page, id, 1);
  await waitClean(page, 1);
  await openParameters(page, 'solid', 'ribbon');
  eq([
    await panel(page).locator('[data-parameter-type="horizontal"] input').inputValue(),
    await panel(page).locator('[data-parameter-type="vertical"] input').inputValue(),
  ], ['80', '40']);
  eq(await saved(page, id), finalDoc, 'reopen must keep the exact saved document');
  assertMeasure(finalDoc, { volume: 32000, bounds: WIDE, featureCount: 1 }, 'reopen-32000');
  await shot(page, '05-parameters-reopened.png');
  await closeParameters(page, 'cancel');
  assertNoPageErrors(errors, 'Fusion Parameters main');
  console.log('Fusion Parameters main browser PASS');
} finally {
  await browser.close();
}
