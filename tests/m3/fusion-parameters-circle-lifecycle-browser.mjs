import assert from 'node:assert/strict';
import {
  assertNoPageErrors, atFusionEditor, createFusionPart, fusionLauncher, launchFusionBrowser, newFusionPage,
  submitFusionCreate,
} from './FusionBrowserHarness.mjs';
import {
  active, assertMeasure, circleSketch, closeParameters, finishExtrude, home, near, openParameters, panel,
  prepareOut, saved, shot, waitClean,
} from './fusion-parameters-support.mjs';

const eq = assert.deepEqual, ok = assert.ok;
const PI = Math.PI;
prepareOut();
const browser = await launchFusionBrowser();
const circleRadius = (page) => page.evaluate(() => {
  const node = [...document.querySelectorAll('[data-sketch-entity-id]')].find(item => item.tagName.toLowerCase() === 'circle');
  return node ? Number(node.getAttribute('r')) : NaN;
});
try {
  {
    const { page, errors } = await newFusionPage(browser);
    await page.goto(home, { waitUntil: 'networkidle' });
    const id = await createFusionPart(page, 'Fusion Parameters Circle');
    await circleSketch(page, 12);
    near(await circleRadius(page), 6, 0.02, 'circle initial radius');
    const doc12 = await saved(page, id);
    eq(doc12.dimensions.map(d => [d.type, d.value, d.driving]), [['diameter', 12, true]]);

    await openParameters(page, 'sketch', 'search');
    eq(await panel(page).getAttribute('data-parameters-workspace'), 'sketch');
    const row = panel(page).locator('[data-parameter-type="diameter"]');
    eq(await row.count(), 1);
    eq([await row.getAttribute('data-parameter-label'), await row.getAttribute('data-parameter-unit')], ['d1', 'мм']);
    const rowText = await row.innerText();
    ok(rowText.includes('Диаметральный размер'), 'diameter row must name its true type');
    ok(!rowText.includes('Радиальный'), 'diameter row must not claim radius semantics');
    const input = row.locator('input');
    eq(await input.inputValue(), '12');
    await input.fill('18');
    await panel(page).locator('[data-parameters-apply]').click();
    await page.waitForFunction(() => document.querySelector('[data-parameter-type="diameter"] input')?.value === '18'
      && document.querySelector('.cad-app')?.getAttribute('data-recompute-status') === 'clean');
    ok((await active(page)).cad, 'Apply must restore .cad-app focus for shortcuts');
    ok(await panel(page).isVisible(), 'Apply keeps the dialog open');
    await page.waitForFunction(() => {
      const node = [...document.querySelectorAll('[data-sketch-entity-id]')].find(item => item.tagName.toLowerCase() === 'circle');
      return node && Math.abs(Number(node.getAttribute('r')) - 9) < 0.02;
    });
    await closeParameters(page, 'escape');
    const doc18 = await saved(page, id);
    eq(doc18.dimensions.map(d => [d.type, d.value]), [['diameter', 18]]);
    await finishExtrude(page, 10);
    await waitClean(page, 1);
    const solidDoc = await saved(page, id);
    assertMeasure(solidDoc, {
      volume: PI * 81 * 10, bounds: { minX: -9, minY: -9, minZ: 0, maxX: 9, maxY: 9, maxZ: 10 },
      featureCount: 1, cylinders: [{ radius: 9 }],
    }, 'circle-18');
    await openParameters(page, 'solid', 'ribbon');
    eq(await panel(page).locator('[data-parameter-type="diameter"] input').inputValue(), '18');
    ok((await panel(page).innerText()).includes('Диаметральный размер'));
    await shot(page, '06-parameters-diameter-solid.png');
    await closeParameters(page, 'cancel');
    assertNoPageErrors(errors, 'Fusion Parameters circle');
  }
  {
    const { page, errors } = await newFusionPage(browser);
    await page.goto(home, { waitUntil: 'networkidle' });
    const title = 'Fusion Parameters Lifecycle';
    const firstId = await createFusionPart(page, title);
    await openParameters(page, 'solid', 'ribbon');
    ok(await panel(page).locator('[data-parameters-empty]').isVisible());

    // New project closes Parameters before the create dialog and never carries stale state.
    await page.locator('.live-quickbuttons [data-command-id="system.new"]').click();
    const createDialog = page.getByRole('dialog', { name: 'Создать проект · Fusion', exact: true });
    await createDialog.waitFor();
    eq(await panel(page).count(), 0, 'new project must close Parameters');
    const secondId = await submitFusionCreate(page, createDialog, 'Fusion Parameters Lifecycle 2');
    ok(secondId !== firstId);
    eq(await panel(page).count(), 0, 'no stale Parameters on the new project');
    await openParameters(page, 'solid', 'search');
    ok(await panel(page).isVisible());

    // Leaving the editor unmounts and closes; Continue reopens without a stale dialog.
    await page.locator('.live-quickbar .live-brand').click();
    await fusionLauncher(page).waitFor();
    eq(await page.locator('[data-testid="fusion-parameters-panel"]').count(), 0, 'home/unmount must close Parameters');
    await fusionLauncher(page).getByRole('button', { name: `Продолжить: ${title}`, exact: true }).click();
    await atFusionEditor(page, firstId, 0);
    await page.waitForTimeout(250);
    eq(await panel(page).count(), 0, 'Continue reopen must not restore a stale dialog');
    await openParameters(page, 'solid', 'ribbon');

    // Editor switch Fusion -> KOMPAS -> Fusion closes and does not leak the dialog.
    await page.locator('select[aria-label="Редактор детали"]').selectOption('kompas');
    await page.waitForURL(url => url.pathname.includes('/cad/kompas/'));
    await page.locator('select[aria-label="Редактор детали"]').selectOption('fusion');
    await page.waitForURL(url => url.pathname.includes('/cad/fusion/'));
    await page.locator('.live-top').waitFor();
    eq(await panel(page).count(), 0, 'editor switch must not leave a stale Parameters dialog');
    for (let index = 0; index < 3; index += 1) {
      await openParameters(page, 'solid', index === 1 ? 'search' : 'ribbon');
      eq(await panel(page).count(), 1, 'exactly one Parameters dialog per session');
      await closeParameters(page, index === 1 ? 'escape' : 'close');
      eq(await panel(page).count(), 0);
    }
    assertNoPageErrors(errors, 'Fusion Parameters lifecycle');
  }
  console.log('Fusion Parameters circle/lifecycle browser PASS');
} finally {
  await browser.close();
}
