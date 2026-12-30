import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { assertNoPageErrors, createFusionPart, launchFusionBrowser, saveFusionDocument } from './FusionBrowserHarness.mjs';
import { assertMeasure, home, makeXYRectangleSketch, waitReady } from './fusion-solid-flow-support.mjs';

const B = { minX: -30, minY: -20, minZ: 0, maxX: 30, maxY: 20, maxZ: 10 };
const outDir = process.env.ASA_FUSION_SHELL_DIR ?? path.join(os.tmpdir(), 'opencode', 'fusion-shell');
await mkdir(outDir, { recursive: true });
const browser = await launchFusionBrowser();
const context = await browser.newContext({
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
});
const page = await context.newPage();
page.setDefaultTimeout(20_000);
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const panel = () => page.locator('[data-testid="fusion-shell-panel"]');
const field = () => panel().locator('[data-shell-field="thickness"]');
const shellButton = () => page.locator('.live-top [data-native-command="FusionShellBodyCommand"]');
const shot = name => page.screenshot({ path: path.join(outDir, name) });
async function layout(label) {
  const l = await page.evaluate(() => {
    const root = document.querySelector('[data-testid="fusion-shell-panel"]');
    const rect = root.getBoundingClientRect();
    const input = root.querySelector('[data-shell-field="thickness"]');
    const ir = input.getBoundingClientRect();
    const style = getComputedStyle(input);
    const buttons = [...root.querySelectorAll('button')]
      .map(button => ({ rect: button.getBoundingClientRect(), style: getComputedStyle(button) }))
      .filter(item => item.rect.width > 0 && item.rect.height > 0 && item.style.display !== 'none' && item.style.visibility !== 'hidden')
      .map(item => ({ w: item.rect.width, h: item.rect.height, l: item.rect.left, r: item.rect.right, t: item.rect.top, b: item.rect.bottom }));
    return {
      vw: innerWidth, vh: innerHeight, overflow: document.documentElement.scrollWidth - innerWidth,
      rect: { l: rect.left, t: rect.top, r: rect.right, b: rect.bottom, w: rect.width },
      input: { h: ir.height, fontSize: parseFloat(style.fontSize), l: ir.left, r: ir.right, t: ir.top, b: ir.bottom },
      buttons,
    };
  });
  assert.equal(l.overflow, 0, `${label}: no horizontal page overflow`);
  assert.ok(l.rect.l >= -1 && l.rect.t >= -1 && l.rect.r <= l.vw + 1 && l.rect.b <= l.vh + 1,
    `${label}: dialog must stay inside viewport ${JSON.stringify(l.rect)}`);
  assert.ok(l.rect.w >= 280, `${label}: dialog needs usable width`);
  assert.ok(l.input.fontSize >= 16, `${label}: input font size ${l.input.fontSize}`);
  assert.ok(l.input.h >= 44, `${label}: input height ${l.input.h}`);
  assert.ok(l.input.l >= l.rect.l - 1 && l.input.r <= l.rect.r + 1
    && l.input.t >= l.rect.t - 1 && l.input.b <= l.rect.b + 1, `${label}: input inside dialog`);
  assert.ok(l.buttons.length >= 4, `${label}: dialog buttons must render`);
  for (const button of l.buttons) {
    assert.ok(button.w >= 44 && button.h >= 44, `${label}: touch target smaller than 44px ${JSON.stringify(button)}`);
    assert.ok(button.l >= l.rect.l - 1 && button.r <= l.rect.r + 1
      && button.t >= l.rect.t - 1 && button.b <= l.rect.b + 1, `${label}: button outside dialog ${JSON.stringify(button)}`);
  }
}
try {
  await page.goto(home, { waitUntil: 'networkidle' });
  const projectId = await createFusionPart(page, 'Fusion Shell Mobile');
  await makeXYRectangleSketch(page, 60, 40);
  await page.locator('.live-top [data-native-command="Extrude"]').tap();
  const extrude = page.locator('.live-parameters[data-command="part.extrude"]');
  await extrude.waitFor();
  await extrude.getByLabel('Расстояние', { exact: true }).fill('10');
  await extrude.locator('.live-commit').tap();
  await extrude.waitFor({ state: 'detached' });
  await waitReady(page, 1);

  await shellButton().tap();
  await panel().waitFor();
  await page.locator('[data-testid="cad-viewport"][data-selection-mode="face"]').waitFor();
  assert.equal(await field().inputValue(), '2', 'default shell thickness');
  await layout('phone 390x844');
  await shot('m01-shell-phone.png');
  await field().tap();
  await field().fill('0');
  assert.equal(await panel().locator('[role="alert"]').textContent(), 'Толщина оболочки должна быть больше 0');
  assert.equal(await panel().locator('.live-commit').isEnabled(), false, 'invalid thickness disables OK');
  await field().fill('2');
  await panel().getByRole('button', { name: 'Отмена', exact: true }).tap();
  await panel().waitFor({ state: 'detached' });
  assert.equal((await saveFusionDocument(page, projectId)).document.features.length, 1, 'Cancel must not commit shell');

  await shellButton().tap();
  await panel().waitFor();
  await field().tap();
  await field().fill('2.5');
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.waitForTimeout(300);
  assert.equal(await panel().isVisible(), true, 'shell dialog survives orientation change');
  assert.equal(await field().inputValue(), '2.5', 'shell thickness survives orientation change');
  await layout('tablet 768x1024');
  await shot('m02-shell-tablet.png');
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.waitForTimeout(300);
  assert.equal(await panel().isVisible(), true, 'shell dialog survives landscape change');
  assert.equal(await field().inputValue(), '2.5', 'shell thickness survives landscape change');
  await layout('tablet landscape 1024x768');
  await shot('m03-shell-landscape.png');

  await field().fill('2');
  await panel().locator('.live-commit').tap();
  await panel().waitFor({ state: 'detached' });
  await waitReady(page, 2);
  const doc = (await saveFusionDocument(page, projectId)).document;
  assert.deepEqual(doc.features.map(feature => feature.type), ['extrude', 'shell']);
  assert.deepEqual(doc.features[1].parameters, { thickness: 2 });
  assert.equal(doc.features[1].inputReferences.length, 0);
  assertMeasure(doc, { volume: 11904, bounds: B, featureCount: 2, stableReferenceCount: 0 }, 'shell-mobile');
  await shot('m04-shell-done.png');
  assertNoPageErrors(errors, 'Fusion shell mobile');
  console.log('Fusion solid shell mobile/tablet PASS');
} finally {
  await context.close();
  await browser.close();
}
