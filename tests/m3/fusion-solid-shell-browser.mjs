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
const shot = name => page.screenshot({ path: path.join(outDir, name) });
const panel = () => page.locator('[data-testid="fusion-shell-panel"]');
const field = () => panel().locator('[data-shell-field="thickness"]');
const hint = () => panel().locator('[data-shell-hint="true"]');
const alert = () => panel().locator('[role="alert"]');
async function openShell() {
  await page.locator('.live-top [data-native-command="FusionShellBodyCommand"]').click();
  await panel().waitFor();
  await page.locator('[data-testid="cad-viewport"][data-selection-mode="face"]').waitFor();
}
async function pickTopFace() {
  await clickWorld(page, [0, 0, 10]);
  await page.locator('.cad-app[data-selected-kind="face"]').waitFor();
  await page.waitForFunction(() => document.querySelector('[data-testid="fusion-shell-panel"]')
    ?.getAttribute('data-shell-face-count') === '1');
}
try {
  browser = await launchFusionBrowser();
  ({ page, errors } = await newFusionPage(browser));
  await page.goto(home, { waitUntil: 'networkidle' });
  id = await createFusionPart(page, title);
  await makeXYRectangleSketch(page, 60, 40);
  await runExtrudeCase(page, id, {
    direction: 'forward', reverse: false, symmetric: false, bounds: B, boundsText: '-30,-20,0,30,20,10', label: 'shell-plate',
  });

  await openShell();
  assert.equal(await field().inputValue(), '2', 'default shell thickness');
  assert.match(await hint().textContent(), /Выберите грани для удаления или нажмите ОК/);
  for (const bad of ['0', '-2', '']) {
    await field().fill(bad);
    await page.waitForTimeout(60);
    assert.equal(await alert().textContent(), 'Толщина оболочки должна быть больше 0');
    assert.equal(await panel().locator('.live-commit').isEnabled(), false, 'invalid thickness disables OK');
  }
  await field().fill('2');
  await page.waitForTimeout(150);
  await pickTopFace();
  assert.match(await hint().textContent(), /Выбрано граней для удаления: 1/);
  await shot('01-shell-face-picked.png');
  await page.keyboard.press('Escape');
  await panel().waitFor({ state: 'detached' });
  assert.equal((await saveFusionDocument(page, id)).document.features.length, 1, 'Escape cancels shell');

  await page.locator('.live-search').fill('Оболочка');
  const result = page.locator('.live-search-results button').filter({ hasText: 'Оболочка' }).first();
  await result.waitFor();
  assert.equal(await result.isEnabled(), true, 'search shell result must be enabled');
  await result.click();
  await panel().waitFor();
  await page.locator('[data-testid="cad-viewport"][data-selection-mode="face"]').waitFor();
  await panel().getByRole('button', { name: 'Отмена', exact: true }).click();
  await panel().waitFor({ state: 'detached' });

  await openShell();
  await panel().locator('.live-commit').click();
  await panel().waitFor({ state: 'detached' });
  await waitReady(page, 2);
  let doc = (await saveFusionDocument(page, id)).document;
  assert.deepEqual(doc.features.map(f => f.type), ['extrude', 'shell']);
  assert.deepEqual(doc.features[1].parameters, { thickness: 2 });
  assert.equal(doc.features[1].inputReferences.length, 0);
  assert.equal(doc.stableReferences.length, 0);
  assertMeasure(doc, { volume: 11904, bounds: B, featureCount: 2, stableReferenceCount: 0 }, 'shell-closed');
  await shot('02-shell-closed.png');
  await undoTo(page, 1);
  assertMeasure((await saveFusionDocument(page, id)).document,
    { volume: 24000, bounds: B, featureCount: 1 }, 'shell-closed-undo');
  await redoTo(page, 2);
  assertMeasure((await saveFusionDocument(page, id)).document,
    { volume: 11904, bounds: B, featureCount: 2 }, 'shell-closed-redo');
  await undoTo(page, 1);
  await waitReady(page, 1);

  await openShell();
  await field().fill('20');
  await page.waitForTimeout(150);
  await pickTopFace();
  await panel().locator('.live-commit').click();
  await page.waitForFunction(() => {
    const root = document.querySelector('[data-testid="fusion-shell-panel"]');
    const commit = root?.querySelector('.live-commit');
    return root && commit && !commit.disabled && /OpenCascade/.test(root.querySelector('[role="alert"]')?.textContent ?? '');
  });
  assert.equal(await page.locator('.cad-app').getAttribute('data-feature-count'), '1', 'failed shell keeps plate');
  assert.equal(await panel().getAttribute('data-shell-face-count'), '1');
  await shot('03-shell-failed.png');
  await page.keyboard.press('Escape');
  await panel().waitFor({ state: 'detached' });
  await waitReady(page, 1);

  await openShell();
  await field().fill('2');
  await page.waitForTimeout(150);
  await pickTopFace();
  await panel().locator('.live-commit').click();
  await panel().waitFor({ state: 'detached' });
  await waitReady(page, 2);
  doc = (await saveFusionDocument(page, id)).document;
  assert.deepEqual(doc.features.map(f => f.type), ['extrude', 'shell']);
  assert.deepEqual(doc.features[1].parameters, { thickness: 2 });
  assert.equal(doc.features[1].name, 'Оболочка 1');
  assert.equal(doc.features[1].inputReferences.length, 1);
  assert.equal(doc.stableReferences.length, 1);
  const ref = doc.stableReferences[0];
  assert.equal(ref.semanticRole, 'shell-remove-face');
  assert.equal(ref.locator.kind, 'face');
  assert.equal(ref.id, doc.features[1].inputReferences[0]);
  assertMeasure(doc, { volume: 7872, bounds: B, featureCount: 2, stableReferenceCount: 1 }, 'shell-open');
  await shot('04-shell-open.png');
  await undoTo(page, 1);
  assertMeasure((await saveFusionDocument(page, id)).document,
    { volume: 24000, bounds: B, featureCount: 1, stableReferenceCount: 1 }, 'shell-open-undo');
  const undo = page.locator('.live-quickbuttons [data-command-id="system.undo"]');
  const redo = page.locator('.live-quickbuttons [data-command-id="system.redo"]');
  await undo.click();
  await page.locator('.cad-app[data-feature-count="1"][data-stable-reference-count="0"][data-runtime-status="ready"]').waitFor({ timeout: 120_000 });
  await redo.click();
  await page.locator('.cad-app[data-feature-count="1"][data-stable-reference-count="1"][data-runtime-status="ready"]').waitFor({ timeout: 120_000 });
  await redo.click();
  await waitReady(page, 2);
  assertMeasure((await saveFusionDocument(page, id)).document,
    { volume: 7872, bounds: B, featureCount: 2, stableReferenceCount: 1 }, 'shell-open-redo');

  const { saved, reopened } = await saveReopen(page, id, title, 1, 2);
  assert.deepEqual(reopened, saved, 'Save/Continue reopened shell intent differs');
  assert.equal(reopened.features.length, 2);
  assert.equal(reopened.features[1].type, 'shell');
  assert.equal(reopened.features[1].parameters.thickness, 2);
  assert.equal(reopened.features[1].inputReferences.length, 1);
  assert.equal(reopened.stableReferences.length, 1);
  assert.equal(reopened.stableReferences[0].semanticRole, 'shell-remove-face');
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
