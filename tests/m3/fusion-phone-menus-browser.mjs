import assert from 'node:assert/strict';
import { assertNoPageErrors, atFusionEditor, createFusionPart, launchFusionBrowser } from './FusionBrowserHarness.mjs';

const base = process.env.ASA_CAD_SHELL_URL ?? 'http://127.0.0.1:8090/';
const SIZES = [[568, 320], [844, 390], [390, 844], [768, 1024]];
const MENUS = [['Отображение', 'Отображение'], ['Сетка и привязки', 'Сетка и привязки']];
const inside = (r, l, t, r2, b, m) => assert.ok(r.l >= l - 1 && r.t >= t - 1 && r.r <= r2 + 1 && r.b <= b + 1, `${m} ${JSON.stringify(r)}`);
async function menuMetrics(menu) {
  return menu.evaluate(() => {
    const R = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
    const e = document.querySelector('.live-nav-menu'), c = getComputedStyle(e);
    const controls = [...e.querySelectorAll('label,input,button')].filter((x) => { const r = x.getBoundingClientRect(), s = getComputedStyle(x); return r.width > 0 && r.height > 0 && s.display !== 'none'; }).map(R);
    const nav = R(document.querySelector('.live-navigation'));
    const title = e.querySelector('strong'), close = e.querySelector('.live-nav-close');
    const types = [...e.querySelectorAll('input')].map((x) => x.type);
    return {
      menu: R(e), nav, title: title ? R(title) : null, titleText: title?.textContent.trim(), close: close ? R(close) : null,
      box: { w: R(e).w, h: R(e).h, l: R(e).l, t: R(e).t, r: R(e).r, b: R(e).b },
      ovy: c.overflowY, sh: e.scrollHeight, ch: e.clientHeight, st: e.scrollTop, types,
      labels: e.querySelectorAll('label').length, inputs: e.querySelectorAll('input').length, buttons: e.querySelectorAll('button').length,
      controls: controls.map((r) => [r.w, r.h]),
      scrollable: e.scrollHeight > e.clientHeight,
      hit: (() => { if (!close) return false; const r = close.getBoundingClientRect(); return !!document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('.live-nav-close'); })(),
    };
  });
}
async function verifySticky(page, menu, m, label) {
  const x = await menuMetrics(menu);
  assert.ok(x.title && x.close, `${label} header/close missing`);
  assert.ok(x.title.t >= x.menu.t - 1 && x.title.b <= x.menu.b + 1 && x.close.t >= x.menu.t - 1 && x.close.b <= x.menu.b + 1, `${label} sticky bars out of menu`);
  inside(x.title, 0, 0, page.viewportSize().width, page.viewportSize().height, `${label} title`);
  inside(x.close, 0, 0, page.viewportSize().width, page.viewportSize().height, `${label} close`);
  assert.ok(x.close.w >= 43.5 && x.close.h >= 43.5 && x.close.w <= x.menu.w + 1 && x.close.h <= x.menu.h + 1, `${label} close size`);
  assert.ok(x.hit, `${label} close intercepted`);
  return x;
}
async function verifySize(browser, [w, h]) {
  const tag = `${w}x${h}`;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage(); page.setDefaultTimeout(20_000);
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  const L = page.locator.bind(page);
  await page.goto(base, { waitUntil: 'networkidle' });
  await atFusionEditor(page, await createFusionPart(page, `Menus ${tag}`), 0);
  assert.ok(await L('.live-viewcube').isVisible(), `${tag} ViewCube visible for stacking test`);

  await L('.live-search').fill('эскиз');
  const results = L('.live-search-results'); await results.waitFor();
  const sr = await results.evaluate((e) => {
    const r = e.getBoundingClientRect();
    const buttons = [...e.querySelectorAll('button')].filter((b) => b.getBoundingClientRect().width > 0).map((b) => b.getBoundingClientRect());
    return { l: r.left, t: r.top, r: r.right, b: r.bottom, count: buttons.length, bw: Math.min(...buttons.map((b) => b.width)), bh: Math.min(...buttons.map((b) => b.height)), overflow: document.documentElement.scrollWidth - innerWidth };
  });
  inside(sr, 0, 0, w, h, `${tag} search results`);
  assert.ok(sr.count > 0 && sr.bw >= 43.5 && sr.bh >= 43.5 && Math.abs(sr.overflow) <= 0, `${tag} search results touch/overflow ${JSON.stringify(sr)}`);
  await L('.live-search').fill('');
  await results.waitFor({ state: 'detached' });
  await page.evaluate(() => document.activeElement?.blur());

  for (const [label, title] of MENUS) {
    await L(`.live-navigation [aria-label="${label}"]`).click();
    const menu = L('.live-nav-menu'); await menu.waitFor();
    const m = await menuMetrics(menu);
    assert.equal(m.titleText, title, `${tag} ${label} title`);
    inside(m.menu, 0, 0, w, h, `${tag} ${label} menu`);
    assert.ok(m.menu.w <= Math.min(280, w - 16) + 1 && m.menu.w >= 200, `${tag} ${label} width ${m.menu.w}`);
    assert.ok(Math.abs((m.nav.t - m.menu.b) - 6) <= 1, `${tag} ${label} nav gap ${m.nav.t - m.menu.b}`);
    assert.equal(m.ovy, 'auto', `${tag} ${label} scrollable overflow`);
    assert.ok(m.labels > 0 && m.inputs > 0 && m.buttons > 0, `${tag} ${label} controls`);
    for (const [cw, ch] of m.controls) assert.ok(cw >= 43.5 && ch >= 43.5, `${tag} ${label} control ${cw}x${ch}`);
    await verifySticky(page, menu, m, `${tag} ${label}`);
    if (label === 'Сетка и привязки') {
      assert.ok(m.types.includes('checkbox') && m.types.includes('radio') && m.types.filter((t) => t === 'number').length === 2, `${tag} grid input types ${m.types}`);
      if (m.scrollable) {
        await menu.locator('input[type=number]').last().scrollIntoViewIfNeeded();
        const after = await verifySticky(page, menu, m, `${tag} grid scrolled`);
        assert.ok(after.st > 0, `${tag} grid did not scroll (${after.st})`);
        const num = await menu.locator('input[type=number]').last().boundingBox();
        assert.ok(num && num.y >= after.title.b - 1 && num.y + num.height <= after.close.t + 1 && num.y + num.height <= h + 1, `${tag} scrolled number input obscured ${JSON.stringify(num)}`);
      } else {
        assert.ok(m.sh <= m.ch + 1, `${tag} grid fit ${m.sh}/${m.ch}`);
      }
      const fixed = menu.getByLabel('Фиксированная сетка');
      await fixed.scrollIntoViewIfNeeded(); await fixed.check();
      assert.equal(await fixed.isChecked(), true, `${tag} fixed grid selected`);
      const first = menu.locator('input[type=number]').first();
      await first.scrollIntoViewIfNeeded(); assert.equal(await first.isEnabled(), true, `${tag} grid step enabled`);
      await first.fill('20'); assert.equal(await first.inputValue(), '20', `${tag} grid step value`);
      const afterFill = await verifySticky(page, menu, m, `${tag} grid edited`);
      const firstBox = await first.boundingBox();
      assert.ok(firstBox && firstBox.y >= afterFill.title.b - 1 && firstBox.y + firstBox.height <= afterFill.close.t + 1, `${tag} number input obscured`);
    }
    const hit = await menu.locator('.live-nav-close').evaluate((e) => { const r = e.getBoundingClientRect(); return !!document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('.live-nav-close'); });
    assert.ok(hit, `${tag} ${label} close not hit before click`);
    await menu.locator('.live-nav-close').click({ timeout: 5_000 });
    await menu.waitFor({ state: 'detached' });
    assert.equal(await L('.live-nav-menu').count(), 0, `${tag} ${label} did not close`);
  }
  assertNoPageErrors(errors, `${tag} menus`);
  await ctx.close();
}
const browser = await launchFusionBrowser();
try {
  for (const size of SIZES) await verifySize(browser, size);
  console.log('  ✓ Fusion phone menus & search results (568x320, 844x390, 390x844, 768x1024)');
} finally { await browser.close(); }
