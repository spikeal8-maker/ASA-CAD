import assert from 'node:assert/strict';
import { assertNoPageErrors, createFusionPart, launchFusionBrowser, newFusionPage } from './FusionBrowserHarness.mjs';
import { clickWorld } from './fusion-solid-flow-support.mjs';
import {
  closeParameters, finishExtrude, home, openParameters, panel, prepareOut,
  rectangleSketchWithDimensions, waitClean,
} from './fusion-parameters-support.mjs';

const eq = assert.equal, ok = assert.ok;
prepareOut();
const browser = await launchFusionBrowser();
try {
  const { page, errors } = await newFusionPage(browser);
  await page.goto(home, { waitUntil: 'networkidle' });
  await createFusionPart(page, 'Fusion Parameters Exclusion');
  await rectangleSketchWithDimensions(page);
  await finishExtrude(page, 10);
  await waitClean(page, 1);
  const hole = page.locator('.live-hole-wizard');
  const search = page.locator('.live-search');
  const queryParameters = async () => {
    await search.fill('Изменить параметры');
    const result = page.locator('.live-search-results button').filter({ hasText: 'Изменить параметры' }).first();
    await result.waitFor();
    return result;
  };
  const clearSearch = async () => {
    await search.fill('');
    await page.locator('.live-search-results').waitFor({ state: 'detached' });
  };

  // Starting the Hole Wizard directly from the ribbon must close an already open Parameters dialog.
  await openParameters(page, 'solid', 'ribbon');
  const holeButton = page.locator('.live-top [data-native-command="FusionHoleCommand"]');
  eq(await holeButton.isEnabled(), true, 'guided Hole must be enabled after extrude');
  await holeButton.click();
  await hole.waitFor();
  eq(await hole.getAttribute('data-hole-stage'), 'support');
  await panel(page).waitFor({ state: 'detached' });
  eq(await page.locator('[data-testid="fusion-parameters-panel"]').count(), 0, 'Hole Wizard start must close Parameters');

  // Support stage runs sketch.create: Parameters is disabled and names the wizard as the reason.
  let result = await queryParameters();
  eq(await result.isDisabled(), true, 'Parameters must be disabled during Hole Wizard support stage');
  ok((await result.getAttribute('title') || '').includes('мастер отверстий'), 'disabled reason must name the Hole Wizard');
  await clearSearch();

  // Complete support step -> circle stage where activeCommand is null: Parameters stays disabled.
  await page.locator('[data-testid="cad-viewport"][data-selection-mode="face"]').waitFor();
  await page.waitForTimeout(300);
  await clickWorld(page, [0, 0, 10]);
  await page.locator('.cad-app[data-selected-kind="face"]').waitFor();
  await page.locator('.live-parameters[data-command="part.sketch.create"] .live-commit').click();
  await page.locator('.cad-app[data-sketch-count="2"]').waitFor();
  await page.locator('.live-workarea[data-workspace="sketch"]').waitFor();
  await hole.locator('[data-hole-step="circle"].current').waitFor();
  eq(await page.locator('.live-workarea').getAttribute('data-active-command'), '', 'circle stage has no active command');
  result = await queryParameters();
  eq(await result.isDisabled(), true, 'Parameters must be disabled during Hole Wizard circle stage');
  ok((await result.getAttribute('title') || '').includes('мастер отверстий'), 'circle stage reason must name the wizard');
  await clearSearch();
  const group = page.locator('.live-sketch-ribbon [data-sketch-group="SketchModifyPanel"]');
  await group.scrollIntoViewIfNeeded();
  await group.click();
  const menu = page.locator('.live-sketch-menu[data-menu-level="0"]').first();
  await menu.waitFor();
  const item = menu.locator('[data-native-menu-command="ChangeParameterCommand"]');
  await item.waitFor();
  eq(await item.isDisabled(), true, 'Sketch ribbon Parameters item must be disabled during Hole Wizard');
  await group.click();
  await menu.waitFor({ state: 'detached' });

  // Closing the wizard re-enables Parameters.
  await page.keyboard.press('Escape');
  await hole.waitFor({ state: 'detached' });
  result = await queryParameters();
  eq(await result.isEnabled(), true, 'Parameters must be re-enabled after the Hole Wizard closes');
  await result.click();
  await panel(page).waitFor();
  await closeParameters(page, 'cancel');
  assertNoPageErrors(errors, 'Fusion Parameters / Hole Wizard exclusion');
  console.log('Fusion Parameters exclusion browser PASS');
} finally {
  await browser.close();
}
