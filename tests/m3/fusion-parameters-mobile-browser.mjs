import assert from 'node:assert/strict';
import path from 'node:path';
import { assertNoPageErrors, createFusionPart, launchFusionBrowser } from './FusionBrowserHarness.mjs';
import {
  circleSketch, closeParameters, home, openParameters, outDir, panel, prepareOut, saved,
} from './fusion-parameters-support.mjs';

const eq = assert.deepEqual, ok = assert.ok;
prepareOut();
const browser = await launchFusionBrowser();
const context = await browser.newContext({
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
});
const page = await context.newPage();
page.setDefaultTimeout(20_000);
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));

async function assertLayout(label) {
  const layout = await page.evaluate(() => {
    const root = document.querySelector('[data-testid="fusion-parameters-panel"]');
    const rect = root.getBoundingClientRect();
    const input = root.querySelector('[data-parameter-type="diameter"] input');
    const inputRect = input.getBoundingClientRect();
    const inputStyle = getComputedStyle(input);
    const buttons = [...root.querySelectorAll('footer button, .live-fusion-parameters-close')]
      .map(button => ({ rect: button.getBoundingClientRect(), style: getComputedStyle(button) }))
      .filter(item => item.rect.width > 0 && item.rect.height > 0 && item.style.display !== 'none' && item.style.visibility !== 'hidden')
      .map(item => ({ w: item.rect.width, h: item.rect.height, l: item.rect.left, r: item.rect.right, t: item.rect.top, b: item.rect.bottom }));
    return {
      vw: innerWidth, vh: innerHeight, overflow: document.documentElement.scrollWidth - innerWidth,
      rect: { l: rect.left, t: rect.top, r: rect.right, b: rect.bottom, w: rect.width, h: rect.height },
      input: { h: inputRect.height, fontSize: parseFloat(inputStyle.fontSize), l: inputRect.left, r: inputRect.right, t: inputRect.top, b: inputRect.bottom },
      buttons,
    };
  });
  eq(layout.overflow, 0, `${label}: no horizontal page overflow`);
  ok(layout.rect.l >= -1 && layout.rect.t >= -1 && layout.rect.r <= layout.vw + 1 && layout.rect.b <= layout.vh + 1,
    `${label}: dialog must stay inside the viewport ${JSON.stringify(layout.rect)}`);
  ok(layout.rect.w >= 280, `${label}: dialog needs usable width`);
  ok(layout.input.fontSize >= 16, `${label}: inputs must use at least 16px text`);
  ok(layout.input.h >= 44, `${label}: inputs must be at least 44px tall`);
  ok(layout.input.l >= layout.rect.l - 1 && layout.input.r <= layout.rect.r + 1
    && layout.input.t >= layout.rect.t - 1 && layout.input.b <= layout.rect.b + 1, `${label}: input inside dialog`);
  ok(layout.buttons.length >= 4, `${label}: footer and close buttons must render`);
  for (const button of layout.buttons) {
    ok(button.w >= 44 && button.h >= 44, `${label}: touch target smaller than 44px ${JSON.stringify(button)}`);
    ok(button.l >= layout.rect.l - 1 && button.r <= layout.rect.r + 1
      && button.t >= layout.rect.t - 1 && button.b <= layout.rect.b + 1, `${label}: button outside dialog ${JSON.stringify(button)}`);
  }
  return layout;
}

try {
  await page.goto(home, { waitUntil: 'networkidle' });
  const id = await createFusionPart(page, 'Fusion Parameters Mobile');
  // Phone bottom sheets cover the sketch origin; place the circle in the unobstructed upper viewport.
  await circleSketch(page, 12, [0, 100]);
  await openParameters(page, 'sketch', 'ribbon');
  await assertLayout('phone 390x844');
  await page.screenshot({ path: path.join(outDir, '07-parameters-phone.png') });
  const input = panel(page).locator('[data-parameter-type="diameter"] input');
  await input.fill('18');
  await panel(page).locator('[data-parameters-apply]').click();
  await page.waitForFunction(() => {
    const root = document.querySelector('[data-testid="fusion-parameters-panel"]');
    const row = root?.querySelector('[data-parameter-type="diameter"]');
    const valueInput = row?.querySelector('input');
    return valueInput?.value === '18' && row?.getAttribute('data-parameter-dirty') === 'false'
      && document.querySelector('.cad-app')?.getAttribute('data-recompute-status') === 'clean';
  });
  ok(await panel(page).isVisible(), 'Apply keeps the phone dialog open');
  await page.waitForFunction(() => {
    const node = [...document.querySelectorAll('[data-sketch-entity-id]')].find(item => item.tagName.toLowerCase() === 'circle');
    return node && Math.abs(Number(node.getAttribute('r')) - 9) < 0.02;
  });
  const edited = await saved(page, id);
  eq(edited.dimensions.map(d => [d.type, d.value]), [['diameter', 18]], 'phone Apply must commit the diameter');
  await page.screenshot({ path: path.join(outDir, '08-parameters-phone-edited.png') });
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.waitForTimeout(250);
  await assertLayout('tablet 768x1024');
  await page.screenshot({ path: path.join(outDir, '09-parameters-tablet.png') });
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.waitForTimeout(250);
  await assertLayout('tablet-landscape 1024x768');
  await closeParameters(page, 'escape');
  assertNoPageErrors(errors, 'Fusion Parameters mobile');
  console.log('Fusion Parameters mobile/tablet browser PASS');
} finally {
  await context.close();
  await browser.close();
}
