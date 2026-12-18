import assert from 'node:assert/strict';
import path from 'node:path';
import {
  assertNoPageErrors, circleSketch, createFusionPart, home, launchFusionBrowser, openRevolve, outDir, prepareOut, saved, waitClean,
} from './fusion-revolve-support.mjs';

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
    const root = document.querySelector('[data-testid="fusion-revolve-panel"]');
    const rect = root.getBoundingClientRect();
    const visible = nodes => [...nodes].map(node => {
      const r = node.getBoundingClientRect(), s = getComputedStyle(node);
      return { r, s };
    }).filter(({ r, s }) => r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden')
      .map(({ r, s }) => ({
        w: r.width, h: r.height, l: r.left, r: r.right, t: r.top, b: r.bottom, font: parseFloat(s.fontSize),
      }));
    return {
      vw: innerWidth, vh: innerHeight, overflow: document.documentElement.scrollWidth - innerWidth,
      rect: { l: rect.left, t: rect.top, r: rect.right, b: rect.bottom, w: rect.width, h: rect.height },
      fields: visible(root.querySelectorAll('.live-param-row input, .live-param-row select')),
      buttons: visible(root.querySelectorAll('button')),
    };
  });
  eq(layout.overflow, 0, `${label}: no horizontal page overflow`);
  ok(layout.rect.l >= -1 && layout.rect.t >= -1 && layout.rect.r <= layout.vw + 1 && layout.rect.b <= layout.vh + 1,
    `${label}: dialog inside viewport ${JSON.stringify(layout.rect)}`);
  ok(layout.rect.w >= 280, `${label}: dialog needs usable width`);
  ok(layout.fields.length >= 3, `${label}: operation/axis/angle controls render`);
  for (const field of layout.fields) {
    ok(field.font >= 16, `${label}: field text at least 16px ${JSON.stringify(field)}`);
    ok(field.h >= 44, `${label}: field at least 44px tall ${JSON.stringify(field)}`);
    ok(field.l >= layout.rect.l - 1 && field.r <= layout.rect.r + 1
      && field.t >= layout.rect.t - 1 && field.b <= layout.rect.b + 1, `${label}: field inside dialog`);
  }
  ok(layout.buttons.length >= 6, `${label}: header, direction and footer buttons render`);
  for (const button of layout.buttons) {
    ok(button.w >= 44 && button.h >= 44, `${label}: touch target below 44px ${JSON.stringify(button)}`);
    ok(button.l >= layout.rect.l - 1 && button.r <= layout.rect.r + 1
      && button.t >= layout.rect.t - 1 && button.b <= layout.rect.b + 1, `${label}: button outside dialog ${JSON.stringify(button)}`);
  }
  return layout;
}

try {
  await page.goto(home, { waitUntil: 'networkidle' });
  const id = await createFusionPart(page, 'Fusion Revolve Mobile');
  await circleSketch(page, [0, 100], 12, 1);
  const p = await openRevolve(page, 'search');
  eq(await p.getAttribute('data-command'), 'part.revolve');
  eq(await p.getAttribute('aria-label'), 'Элемент вращения');
  eq(await p.locator('[data-revolve-axis-select]').inputValue(), 'horizontal');
  eq(await p.locator('[data-revolve-field="angle"]').inputValue(), '360');
  ok(await p.locator('option[value="cut"]').getAttribute('disabled') !== null);
  await assertLayout('phone 390x844');
  await page.screenshot({ path: path.join(outDir, '04-revolve-phone.png') });

  await p.locator('[data-revolve-field="angle"]').fill('180');
  await p.locator('[data-revolve-direction="reverse"]').click();
  eq(await p.locator('[data-revolve-direction="reverse"]').getAttribute('aria-pressed'), 'true');
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.waitForTimeout(250);
  await assertLayout('tablet 768x1024');
  await page.screenshot({ path: path.join(outDir, '05-revolve-tablet.png') });
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.waitForTimeout(250);
  await assertLayout('tablet-landscape 1024x768');
  await page.screenshot({ path: path.join(outDir, '06-revolve-tablet-landscape.png') });

  await p.locator('.live-commit').click();
  await p.waitFor({ state: 'detached' });
  await waitClean(page, 1);
  const doc = await saved(page, id);
  eq(doc.features[0].type, 'revolve');
  eq(doc.features[0].parameters, { sketchId: doc.sketches[0].id, angle: 180, axis: 'horizontal', reverse: true });
  assertNoPageErrors(errors, 'Fusion Revolve mobile');
  console.log('Fusion Revolve mobile/tablet browser PASS');
} finally {
  await context.close();
  await browser.close();
}
