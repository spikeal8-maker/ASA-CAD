import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { assertNoPageErrors, createFusionPart, launchFusionBrowser, newFusionPage, saveFusionDocument } from './FusionBrowserHarness.mjs';
import {
  assertMeasure, clickWorld, home, makeXYRectangleSketch, redoTo, runExtrudeCase, saveReopen, undoTo, waitReady,
} from './fusion-solid-flow-support.mjs';

const title = 'Fusion Solid Shell Flow';
const B = { minX: -30, minY: -20, minZ: 0, maxX: 30, maxY: 20, maxZ: 10 };
const outDir = process.env.ASA_FUSION_SHELL_DIR ?? path.join(os.tmpdir(), 'opencode', 'fusion-shell');
await mkdir(outDir, { recursive: true });
let browser, page, errors, id, failure;
const eq = assert.equal, de = assert.deepEqual, match = assert.match;
const panel = () => page.locator('[data-testid="fusion-shell-panel"]');
const field = () => panel().locator('[data-shell-field="thickness"]');
const hint = () => panel().locator('[data-shell-hint="true"]');
const alert = () => panel().locator('[role="alert"]');
const commitBtn = () => panel().locator('.live-commit');
const faceMode = () => page.locator('[data-testid="cad-viewport"][data-selection-mode="face"]');
const appAttr = name => page.locator('.cad-app').getAttribute(name);
const quick = cmd => page.locator(`.live-quickbuttons [data-command-id="system.${cmd}"]`);
const detached = () => panel().waitFor({ state: 'detached' });
const picked = () => page.locator('.cad-app[data-selected-kind="face"]').waitFor();
const settle = () => page.waitForTimeout(150);
const shot = name => page.screenshot({ path: path.join(outDir, name) });
const doc = async () => (await saveFusionDocument(page, id)).document;
async function openShell() {
  await page.locator('.live-top [data-native-command="FusionShellBodyCommand"]').click();
  await panel().waitFor(); await faceMode().waitFor();
}
async function pick(world, count = 1) {
  await clickWorld(page, world); await picked();
  await page.waitForFunction(n => document.querySelector('[data-testid="fusion-shell-panel"]')
    ?.getAttribute('data-shell-face-count') === String(n), count);
}
async function commit() {
  await commitBtn().click(); await detached(); await waitReady(page, 2);
}
try {
  browser = await launchFusionBrowser();
  ({ page, errors } = await newFusionPage(browser));
  await page.goto(home, { waitUntil: 'networkidle' });
  id = await createFusionPart(page, title);
  await makeXYRectangleSketch(page, 60, 40);
  const plate = await runExtrudeCase(page, id, {
    direction: 'forward', reverse: false, symmetric: false, bounds: B, boundsText: '-30,-20,0,30,20,10', label: 'shell-plate',
  });

  await openShell();
  eq(await field().inputValue(), '2', 'default thickness');
  match(await hint().textContent(), /Выберите грани для удаления или нажмите ОК/);
  for (const bad of ['0', '-2', '']) {
    await field().fill(bad); await page.waitForTimeout(60);
    eq(await alert().textContent(), 'Толщина оболочки должна быть больше 0');
    eq(await commitBtn().isEnabled(), false, 'invalid disables OK');
  }
  await field().fill('2'); await settle(); await pick([0, 0, 10]);
  match(await hint().textContent(), /Выбрано граней для удаления: 1/);
  await shot('01-shell-face-picked.png');
  await page.keyboard.press('Escape'); await detached();
  eq((await doc()).features.length, 1, 'Escape cancel');

  await page.locator('.live-search').fill('Оболочка');
  const result = page.locator('.live-search-results button').filter({ hasText: 'Оболочка' }).first();
  await result.waitFor(); eq(await result.isEnabled(), true, 'search enabled');
  await result.click(); await panel().waitFor(); await faceMode().waitFor();
  await panel().getByRole('button', { name: 'Отмена', exact: true }).click(); await detached();

  await openShell(); await field().fill('20'); await settle();
  await page.locator('.live-viewcube .cube-home').click(); await settle();
  await pick([0, 0, 10]); await pick([30, 0, 5], 2);
  eq(await quick('redo').isDisabled(), true, 'no fresh redo');
  await commitBtn().click();
  await page.waitForFunction(() => {
    const root = document.querySelector('[data-testid="fusion-shell-panel"]');
    const commit = root?.querySelector('.live-commit');
    return root && commit && !commit.disabled && /Оболочка не построена/.test(root.querySelector('[role="alert"]')?.textContent ?? '');
  });
  eq(await panel().isVisible(), true, 'panel stays open');
  eq(await panel().getAttribute('data-shell-face-count'), '2');
  eq(await appAttr('data-feature-count'), '1', 'plate kept');
  eq(await appAttr('data-stable-reference-count'), '0', 'no refs');
  de(await doc(), plate, 'doc unchanged');
  eq(await quick('redo').isDisabled(), true, 'redo disabled');
  await quick('redo').evaluate(el => el.click());
  await page.keyboard.press('Control+y'); await settle();
  eq(await appAttr('data-feature-count'), '1', 'still plate');
  eq(await appAttr('data-stable-reference-count'), '0', 'no orphan refs');
  await shot('03-shell-failed.png');
  await page.keyboard.press('Escape'); await detached(); await waitReady(page, 1);

  await openShell(); await commit();
  let d = await doc();
  de(d.features.map(f => f.type), ['extrude', 'shell']);
  de(d.features[1].parameters, { thickness: 2 });
  eq(d.features[1].inputReferences.length, 0); eq(d.stableReferences.length, 0);
  assertMeasure(d, { volume: 11904, bounds: B, featureCount: 2, stableReferenceCount: 0 }, 'shell-closed');
  await shot('02-shell-closed.png');
  await undoTo(page, 1);
  assertMeasure(await doc(), { volume: 24000, bounds: B, featureCount: 1 }, 'shell-closed-undo');
  await redoTo(page, 2);
  assertMeasure(await doc(), { volume: 11904, bounds: B, featureCount: 2 }, 'shell-closed-redo');
  await undoTo(page, 1); await waitReady(page, 1);

  await openShell(); await field().fill('2'); await settle(); await pick([0, 0, 10]); await commit();
  d = await doc();
  de(d.features.map(f => f.type), ['extrude', 'shell']);
  de(d.features[1].parameters, { thickness: 2 });
  eq(d.features[1].name, 'Оболочка 1');
  eq(d.features[1].inputReferences.length, 1); eq(d.stableReferences.length, 1);
  const ref = d.stableReferences[0];
  eq(ref.semanticRole, 'shell-remove-face'); eq(ref.locator.kind, 'face');
  eq(ref.id, d.features[1].inputReferences[0]);
  assertMeasure(d, { volume: 7872, bounds: B, featureCount: 2, stableReferenceCount: 1 }, 'shell-open');
  await shot('04-shell-open.png');
  await undoTo(page, 1);
  assertMeasure(await doc(), { volume: 24000, bounds: B, featureCount: 1, stableReferenceCount: 1 }, 'shell-open-undo');
  await quick('undo').click();
  await page.locator('.cad-app[data-feature-count="1"][data-stable-reference-count="0"][data-runtime-status="ready"]').waitFor({ timeout: 120_000 });
  await quick('redo').click();
  await page.locator('.cad-app[data-feature-count="1"][data-stable-reference-count="1"][data-runtime-status="ready"]').waitFor({ timeout: 120_000 });
  await quick('redo').click(); await waitReady(page, 2);
  assertMeasure(await doc(), { volume: 7872, bounds: B, featureCount: 2, stableReferenceCount: 1 }, 'shell-open-redo');

  const { saved, reopened } = await saveReopen(page, id, title, 1, 2);
  de(reopened, saved, 'reopen differs');
  eq(reopened.features.length, 2); eq(reopened.features[1].type, 'shell');
  eq(reopened.features[1].parameters.thickness, 2); eq(reopened.features[1].inputReferences.length, 1);
  eq(reopened.stableReferences.length, 1);
  eq(reopened.stableReferences[0].semanticRole, 'shell-remove-face');
  assertMeasure(reopened, { volume: 7872, bounds: B, featureCount: 2, stableReferenceCount: 1 }, 'shell-reopened');
  await shot('05-shell-reopened.png');
  assertNoPageErrors(errors, 'Fusion shell');
  console.log('Fusion solid shell PASS');
} catch (error) {
  failure = error;
  if (page) await page.screenshot({ path: path.join(outDir, 'failure-shell.png') }).catch(() => {});
} finally {
  await browser?.close().catch(() => {});
}
if (failure) throw failure;
