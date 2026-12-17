import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertNoPageErrors, atFusionEditor, createFusionPart, launchFusionBrowser, newFusionPage, submitFusionCreate } from './FusionBrowserHarness.mjs';
const eq = assert.deepEqual, ok = assert.ok;
const home = new URL(process.env.ASA_CAD_SHELL_URL ?? 'http://127.0.0.1:8090/').href;
const root = fileURLToPath(new URL('../../', import.meta.url));
const P = '.live-parameters[data-command="part.box"]';
const tsx = path.join(root, 'vendor/toubkal/node_modules/tsx/dist/cli.mjs');
let browser, page, errors = [];
const panel = () => page.locator(P);
const active = () => page.evaluate(() => ({
  cad: document.activeElement?.matches('.cad-app') === true,
  label: document.activeElement?.getAttribute('aria-label') || '',
}));
async function openBox() {
  await page.locator('.live-top [data-native-group="SolidCreatePanel"]').click();
  const menu = page.locator('.live-menu').first(); await menu.waitFor();
  await menu.locator('[data-native-menu-command="PrimitiveBox"]').click(); await panel().waitFor();
}
const gone = () => panel().waitFor({ state: 'detached' });
const clean = n => page.locator(`.cad-app[data-feature-count="${n}"][data-runtime-status="ready"][data-recompute-status="clean"]`).waitFor({ timeout: 120000 });

execFileSync(process.execPath, [tsx, path.join(root, 'tests/m3/FusionBoxController.ts')], { cwd: root, encoding: 'utf8' });
browser = await launchFusionBrowser();
try {
  ({ page, errors } = await newFusionPage(browser));
  await page.goto(home, { waitUntil: 'networkidle' });
  await createFusionPart(page, 'Fusion Box Lifecycle');

  // New document dismisses the open Box; a fresh document mounts with no stale dialog.
  await openBox();
  await page.locator('.live-quickbuttons [data-command-id="system.new"]').click();
  const dialog = page.getByRole('dialog'); await dialog.waitFor();
  const newId = await submitFusionCreate(page, dialog, 'Fusion Box Lifecycle New');
  await atFusionEditor(page, newId, 0);
  eq(await panel().count(), 0, 'no stale Box on new document');
  await openBox();
  await panel().getByRole('button', { name: 'Отмена', exact: true }).click(); await gone();

  // Open focuses first field; Enter commits; focus returns to .cad-app so Ctrl+Z/Y work.
  await openBox();
  eq((await active()).label, 'Длина', 'first Box field autofocus');
  await page.keyboard.press('Enter');
  await gone(); await clean(1);
  ok((await active()).cad, 'focus restored after commit');
  await page.keyboard.press('Control+z');
  await page.locator('.cad-app[data-feature-count="0"]').waitFor();
  await page.keyboard.press('Control+y');
  await clean(1);

  // Escape and Cancel/x close and restore focus; shortcuts keep working.
  await openBox();
  eq((await active()).label, 'Длина');
  await page.keyboard.press('Escape');
  await gone();
  ok((await active()).cad, 'focus restored after Escape');
  await page.keyboard.press('Control+z');
  await page.locator('.cad-app[data-feature-count="0"]').waitFor();
  await page.keyboard.press('Control+y');
  await clean(1);

  await openBox();
  await panel().getByRole('button', { name: 'Отмена', exact: true }).click();
  await gone(); ok((await active()).cad, 'focus restored after Cancel');
  await openBox();
  await panel().getByRole('button', { name: 'Отменить команду', exact: true }).click();
  await gone(); ok((await active()).cad, 'focus restored after x');

  // Entering sketch via timeline closes Box; leaving sketch leaves it closed.
  await openBox();
  await page.locator('.live-timeline [data-timeline-sketch]').first().click();
  await page.locator('.live-workarea[data-workspace="sketch"]').waitFor();
  await gone();
  await page.locator('[data-palette-command="sketch.finish"]').click();
  await page.locator('.live-workarea[data-workspace="solid"]').waitFor();
  eq(await panel().count(), 0, 'no stale Box after leaving sketch');
  await openBox();
  await panel().getByRole('button', { name: 'Отмена', exact: true }).click(); await gone();

  // Editor switch Fusion -> KOMPAS -> Fusion keeps the same app but not the dialog.
  await openBox();
  await page.locator('select[aria-label="Редактор детали"]').selectOption('kompas');
  await page.waitForURL(url => url.pathname.includes('/cad/kompas/'));
  await page.locator('select[aria-label="Редактор детали"]').selectOption('fusion');
  await page.waitForURL(url => url.pathname.includes('/cad/fusion/'));
  await page.locator('.live-top').waitFor();
  eq(await panel().count(), 0, 'no stale Box after editor switch');
  await openBox();
  await panel().getByRole('button', { name: 'Отмена', exact: true }).click(); await gone();
  assertNoPageErrors(errors, 'fusion box lifecycle');
  console.log('  ✓ Fusion Box lifecycle: focus/Ctrl+Z, Escape/cancel/x, sketch, editor switch, new document, controller rollback');
} finally {
  await browser.close();
}
