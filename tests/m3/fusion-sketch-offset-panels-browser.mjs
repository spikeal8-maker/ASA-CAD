import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  assertNoPageErrors, createFusionPart, createFusionXYSketch, launchFusionBrowser, newFusionPage,
} from './FusionBrowserHarness.mjs';
import { clickEntity, noSnap, rectangle } from './FusionMeasureHarness.mjs';

const base = process.env.ASA_CAD_SHELL_URL ?? 'http://127.0.0.1:8090/';
const out = process.env.ASA_FUSION_OFFSET_SHOTS ?? path.join(os.tmpdir(), 'opencode', 'fusion-sketch-offset');
mkdirSync(out, { recursive: true });
const OP = '[data-testid="fusion-offset-panel"]';
const MP = '[data-testid="fusion-measure-panel"]';

const browser = await launchFusionBrowser();
const { page, errors } = await newFusionPage(browser);
try {
  await page.goto(base, { waitUntil: 'networkidle' });
  await createFusionPart(page, 'Fusion Offset panels');
  await createFusionXYSketch(page);
  await noSnap(page);
  await rectangle(page, 40, 20);
  await clickEntity(page, 0);
  await page.locator('.cad-app[data-selected-sketch-entity-id]').waitFor();
  const L = (selector) => page.locator(selector);
  const search = async (text, id) => {
    await L('.live-search').fill(text);
    const result = L(`.live-search-results [data-command-id="${id}"]`);
    await result.waitFor();
    assert.equal(await result.isEnabled(), true, `${id} search result must be enabled`);
    await result.click();
  };
  const closeMeasure = async () => {
    await L(`${MP} .live-measure-close`).click();
    await L(MP).waitFor({ state: 'detached' });
  };
  const closeOffset = async () => {
    await L(OP).getByRole('button', { name: 'Отмена', exact: true }).click();
    await L(OP).waitFor({ state: 'detached' });
  };
  const assertPanelInside = async (selector, label) => {
    const box = await L(selector).evaluate((node) => {
      const r = node.getBoundingClientRect();
      return {
        l: r.left, t: r.top, r: r.right, b: r.bottom,
        vw: innerWidth, vh: innerHeight, overflow: document.documentElement.scrollWidth - innerWidth,
      };
    });
    assert.equal(box.overflow, 0, `${label}: no horizontal overflow`);
    assert.ok(box.l >= -1 && box.t >= -1 && box.r <= box.vw + 1 && box.b <= box.vh + 1,
      `${label}: panel must remain inside viewport ${JSON.stringify(box)}`);
  };
  const expectExclusive = async (open, closed, label) => {
    await L(open).waitFor();
    await L(closed).waitFor({ state: 'detached' });
    assert.equal(await L(closed).count(), 0, `${label}: ${closed} must close`);
    if (open === OP) await L('[data-testid="sketch-offset-preview"]').waitFor();
    else assert.equal(await L('[data-testid="sketch-offset-preview"]').count(), 0, `${label}: no stale offset preview`);
  };

  // Desktop: Offset then Measure — Measure replaces Offset.
  await search('Смещение', 'sketch.offset');
  await expectExclusive(OP, MP, 'desktop offset opened');
  await search('Измерить', 'part.measure');
  await expectExclusive(MP, OP, 'desktop offset -> measure');
  await assertPanelInside(MP, 'desktop measure');
  await page.screenshot({ path: path.join(out, '06-offset-then-measure.png') });
  await closeMeasure();

  // Desktop: Measure then Offset — Offset replaces Measure and restores focus.
  await clickEntity(page, 0);
  await search('Измерить', 'part.measure');
  await L(MP).waitFor();
  await search('Смещение', 'sketch.offset');
  await expectExclusive(OP, MP, 'desktop measure -> offset');
  await assertPanelInside(OP, 'desktop offset');
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-offset-field') === 'distance'), true,
    'Offset dialog owns focus after replacing Measure');
  await closeOffset();

  // Phone and tablet: same mutual exclusion, single bottom sheet inside the viewport.
  for (const [width, height] of [[390, 844], [768, 1024]]) {
    const tag = `${width}x${height}`;
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(250);
    await clickEntity(page, 0);
    await search('Измерить', 'part.measure');
    await L(MP).waitFor();
    await search('Смещение', 'sketch.offset');
    await expectExclusive(OP, MP, `${tag} measure -> offset`);
    await assertPanelInside(OP, `${tag} offset`);
    await closeOffset();
    await search('Измерить', 'part.measure');
    await expectExclusive(MP, OP, `${tag} offset -> measure`);
    await assertPanelInside(MP, `${tag} measure`);
    await closeMeasure();
    await page.screenshot({ path: path.join(out, `07-offset-exclusion-${tag}.png`) });
  }

  assertNoPageErrors(errors, 'Fusion Offset panel exclusion');
  console.log('Fusion sketch offset panel exclusion PASS');
} finally {
  await browser.close();
}
