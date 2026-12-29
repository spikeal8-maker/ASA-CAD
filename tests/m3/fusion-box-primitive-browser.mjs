import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertNoPageErrors, atFusionEditor, createFusionPart, fusionLauncher, launchFusionBrowser, newFusionPage, saveFusionDocument } from './FusionBrowserHarness.mjs';
const eq = assert.deepEqual, ok = assert.ok;
const home = new URL(process.env.ASA_CAD_SHELL_URL ?? 'http://127.0.0.1:8090/').href;
const out = process.env.ASA_FUSION_BOX_DIR ?? 'C:/Users/spike/AppData/Local/Temp/opencode/fusion-box-primitive';
const root = fileURLToPath(new URL('../../', import.meta.url));
const P = '.live-parameters[data-command="part.box"]';
let browser, page, errors = [], projectId;
const panel = () => page.locator(P), field = n => panel().getByRole('spinbutton', { name: n, exact: true });
const shot = n => page.screenshot({ path: path.join(out, n) });
const saved = async () => (await saveFusionDocument(page, projectId)).document;
const clean = n => page.locator(`.cad-app[data-feature-count="${n}"][data-runtime-status="ready"][data-recompute-status="clean"]`).waitFor({ timeout: 120000 });
const gone = () => panel().waitFor({ state: 'detached' });
const checkBounds = async e => (await page.locator('[data-testid="cad-viewport"]').getAttribute('data-bounds')).split(',').map(Number).forEach((v, i) => ok(Math.abs(v - e[i]) <= 0.15, `bounds[${i}] ${v}!=${e[i]}`));
async function openBox() {
  await page.locator('.live-top [data-native-group="SolidCreatePanel"]').click();
  const m = page.locator('.live-menu').first(); await m.waitFor();
  await m.locator('[data-native-menu-command="PrimitiveBox"]').click(); await panel().waitFor();
}
async function oracle(cases) {
  const file = path.join(out, 'oracle-input.json'); await writeFile(file, JSON.stringify({ cases }));
  const s = execFileSync(process.execPath, [path.join(root, 'vendor/toubkal/node_modules/tsx/dist/cli.mjs'), path.join(root, 'tests/m3/FusionBoxOracle.ts'), file], { cwd: root, encoding: 'utf8', maxBuffer: 4194304 });
  return JSON.parse(s.trim().split('\n').at(-1)).results;
}
await mkdir(out, { recursive: true });
browser = await launchFusionBrowser();
try {
  ({ page, errors } = await newFusionPage(browser));
  await page.goto(home, { waitUntil: 'networkidle' });
  projectId = await createFusionPart(page, 'Fusion Box Primitive');

  await page.locator('.live-top [data-native-group="SolidCreatePanel"]').click();
  const menu = page.locator('.live-menu').first(); await menu.waitFor();
  const item = menu.locator('[data-native-menu-command="PrimitiveBox"]');
  ok(await item.isEnabled()); assert.match(await item.innerText(), /Брусок/);
  const cylinder = menu.locator('[data-native-menu-command="PrimitiveCylinder"]');
  ok(await cylinder.isEnabled()); assert.match(await cylinder.getAttribute('title'), /Цилиндр/);
  const coil=menu.locator('[data-native-menu-command="PrimitiveCoil"]');
  ok(await coil.isEnabled());
  await coil.click();
  const spring=page.locator('.cad-construction');
  await spring.waitFor();
  assert.match(await spring.getAttribute('aria-label'), /Спираль/);
  await spring.getByLabel('Закрыть',{exact:true}).click();
  await spring.waitFor({state:'hidden'});
  await page.locator('.live-top [data-native-group="SolidCreatePanel"]').click();
  await item.click(); await panel().waitFor();
  eq(await Promise.all(['Длина', 'Ширина', 'Высота'].map(n => field(n).inputValue())), ['60', '40', '10']);
  const st = await panel().evaluate(el => { const c = getComputedStyle(el), r = el.getBoundingClientRect();
    return [Math.round(r.width), c.backgroundColor, el.getAttribute('role'), el.getAttribute('aria-label')]; });
  eq(st, [286, 'rgb(245, 245, 245)', 'dialog', 'Брусок']); await shot('01-box-panel-desktop.png');

  const commit = panel().locator('.live-commit'), error = panel().locator('.live-param-error');
  for (const bad of ['0', '-1', '100001', '']) {
    await field('Длина').fill(bad); ok(await commit.isDisabled(), `OK disabled for "${bad}"`);
    await error.waitFor(); eq(await error.innerText(), 'Размеры бруска должны быть от 0,01 до 100 000 мм');
    eq(await field('Длина').getAttribute('aria-invalid'), 'true');
  }
  await shot('02-box-validation.png');
  await field('Длина').fill('60'); ok(await commit.isEnabled());
  await panel().getByRole('button', { name: 'Отмена', exact: true }).click(); await gone();
  const emptyDoc = await saved(); eq([emptyDoc.sketches.length, emptyDoc.features.length, emptyDoc.bodies.length], [0, 0, 0]);

  await page.locator('.live-search').fill('Брусок');
  const result = page.locator('.live-search-results button').filter({ hasText: 'Брусок' }).first();
  await result.waitFor(); ok(await result.isEnabled());
  await result.click(); await panel().waitFor();
  await field('Высота').fill('25'); await page.keyboard.press('Escape'); await gone();
  eq(await saved(), emptyDoc);

  await openBox(); await commit.click(); await gone(); await clean(1);
  eq(await page.locator('.cad-app').getAttribute('data-sketch-count'), '1');
  const first = await saved();
  eq(first.features[0].parameters.sketchId, first.sketches[0].id);
  await checkBounds([-30, -20, 0, 30, 20, 10]);
  const [g1] = await oracle([{ name: 'first-box', document: first, expect: 'first' }]);
  ok(Math.abs(g1.volume - 24000) < 1e-4 && g1.featureCount === 1 && g1.uniqueIds && g1.cleanSerialization);
  await shot('03-box-solid.png');

  await page.locator('.live-quickbuttons [data-command-id="system.undo"]').click();
  await page.locator('.cad-app[data-feature-count="0"]').waitFor();
  const undone = await saved(); eq([undone.sketches.length, undone.features.length, undone.bodies.length], [0, 0, 0]);
  await page.locator('.live-quickbuttons [data-command-id="system.redo"]').click(); await clean(1);
  eq(await saved(), first);

  await page.getByRole('button', { name: 'ASA CAD — на главную', exact: true }).click();
  await fusionLauncher(page).waitFor();
  await fusionLauncher(page).getByRole('button', { name: /^Продолжить:/ }).click();
  await atFusionEditor(page, projectId, 1); await clean(1);
  eq(await saved(), first);
  await checkBounds([-30, -20, 0, 30, 20, 10]); await shot('04-box-reopened.png');

  await openBox();
  await field('Длина').fill('20'); await field('Ширина').fill('20'); await field('Высота').fill('30');
  await commit.click(); await gone(); await clean(2);
  const two = await saved(); eq(two.features.map(f => f.parameters.sketchId), two.sketches.map(s => s.id));
  await checkBounds([-30, -20, 0, 30, 20, 30]);
  const [g2] = await oracle([{ name: 'two-boxes', document: two, expect: 'union' }]);
  ok(Math.abs(g2.volume - 32000) < 1e-3 && g2.featureCount === 2 && g2.uniqueIds && g2.cleanSerialization);
  await shot('05-box-union.png');
  await page.locator('.live-quickbuttons [data-command-id="system.undo"]').click(); await clean(1);
  eq(await saved(), first);
  await page.locator('.live-quickbuttons [data-command-id="system.redo"]').click(); await clean(2);
  eq(await saved(), two);

  await page.locator('.live-top [data-native-command="SketchCreate"]').click();
  const sketchPanel = page.locator('.live-parameters[data-command="part.sketch.create"]'); await sketchPanel.waitFor();
  await page.locator('.live-top [data-native-group="SolidCreatePanel"]').click();
  const menu2 = page.locator('.live-menu').first(); await menu2.waitFor();
  const blocked = menu2.locator('[data-native-menu-command="PrimitiveBox"]');
  ok(await blocked.isDisabled());
  assert.match(await blocked.getAttribute('title'), /Завершите текущую операцию/);
  await page.keyboard.press('Escape'); await menu2.waitFor({ state: 'detached' });
  ok(await sketchPanel.isVisible(), 'Escape closes the menu without abandoning the current sketch command');
  await page.keyboard.press('Escape');
  await sketchPanel.waitFor({ state: 'detached' });
  await page.locator('.live-top [data-native-group="SolidCreatePanel"]').click();
  const menu3 = page.locator('.live-menu').first(); await menu3.waitFor();
  ok(await menu3.locator('[data-native-menu-command="PrimitiveBox"]').isEnabled());
  await page.keyboard.press('Escape'); await menu3.waitFor({ state: 'detached' });
  assertNoPageErrors(errors, 'fusion box');
  console.log('  ✓ Fusion Box primitive: menu/search, validation, cancel, oracle geometry, undo/redo, reopen, additive union');
} finally {
  await browser.close();
}

await import('./fusion-ribbon-menus-browser.mjs');
await import('./fusion-round-primitives-browser.mjs');
await import('./fusion-stl-export-browser.mjs');
await import('./fusion-body-tools-browser.mjs');
await import('./fusion-align-browser.mjs');
