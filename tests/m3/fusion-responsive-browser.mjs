import assert from 'node:assert/strict';
import { assertNoPageErrors, atFusionEditor, createFusionPart, createFusionXYSketch, launchFusionBrowser, newFusionPage } from './FusionBrowserHarness.mjs';

const base = process.env.ASA_CAD_SHELL_URL ?? 'http://127.0.0.1:8090/';
const D = { qb: '.live-quickbar', rb: '.live-ribbon', ws: '.live-workspace', tabs: '.live-tabs', groups: '.live-groups', tree: '.live-tree', cube: '.live-viewcube', nav: '.live-navigation', tl: '.live-timeline', scene: '.live-scene', work: '.live-workarea' };
const P = { ...D, pal: '.live-sketch-palette', ssc: '.live-sketch-scroll', toast: '.live-toast', search: '.live-search', settings: '.mobile-ui-settings-launcher' };
const T = ['.live-quickbar button', '.live-tabs button', '.live-tool', '.live-tree button', '.live-navigation > button', '.live-timeline button', '.cube-home', '.cube-roll button', '.cube-menu-button', '.cube-adjacent button', '.live-sketch-palette button'];

function near(a, e, m) { assert.ok(Math.abs(a - e) <= 1, `${m}: ${a} != ${e}`); }
function separate(a, b, m) {
  if (!a || !b) return;
  const x = Math.min(a.right, b.right) - Math.max(a.left, b.left), y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  assert.ok(x <= 0 || y <= 0, `${m} overlap ${Math.round(x)}x${Math.round(y)}`);
}
async function measure(page, map) {
  return page.evaluate((map) => {
    const box = (s) => { const el = document.querySelector(s); if (!el) return null; const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height, sw: el.scrollWidth, ovx: cs.overflowX, display: cs.display }; };
    return { vw: innerWidth, scroll: document.documentElement.scrollWidth - innerWidth, b: Object.fromEntries(Object.entries(map).map(([k, s]) => [k, box(s)])) };
  }, map);
}
async function small(page, selectors) {
  return page.evaluate((selectors) => { const bad = []; for (const s of selectors) for (const el of document.querySelectorAll(s)) { const r = el.getBoundingClientRect(); if (r.width > 0 && r.height > 0 && (r.width < 43.5 || r.height < 43.5)) bad.push(`${s}:${Math.round(r.width)}x${Math.round(r.height)}`); } return bad; }, selectors);
}
async function touchPage(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await context.newPage(); page.setDefaultTimeout(20_000);
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  return { context, page, errors };
}

async function main() {
  const browser = await launchFusionBrowser();
  try {
    const { page, errors } = await newFusionPage(browser);
    await page.goto(base, { waitUntil: 'networkidle' });
    await atFusionEditor(page, await createFusionPart(page, 'Responsive desktop'), 0);
    const full = await measure(page, D), s = full.b;
    assert.equal(full.scroll, 0);
    near(s.qb.h, 30, 'd qb'); near(s.rb.h, 88, 'd ribbon'); near(s.ws.w, 108, 'd ws w'); near(s.ws.h, 69, 'd ws h');
    near(s.tabs.h, 23, 'd tabs'); near(s.groups.h, 64, 'd groups'); near(s.tree.w, 298, 'd tree');
    near(s.cube.w, 190, 'd cube w'); near(s.cube.h, 200, 'd cube h'); near(s.nav.h, 27, 'd nav');
    near(s.tl.h, 44, 'd timeline');
    near(s.scene.h, 918, 'd scene'); near(s.work.h, 962, 'd workarea');
    separate(s.cube, s.tree, 'd cube/tree'); separate(s.nav, s.tl, 'd nav/timeline');
    await createFusionXYSketch(page);
    const skFull = await measure(page, { ...D, pal: '.live-sketch-palette', ssc: '.live-sketch-scroll' }), k = skFull.b;
    assert.equal(skFull.scroll, 0);
    near(k.qb.h, 37, 's qb'); near(k.rb.h, 97, 's ribbon'); near(k.ws.w, 126, 's ws w'); near(k.ws.h, 70, 's ws h');
    near(k.cube.w, 110, 's cube w'); near(k.cube.h, 116, 's cube h'); near(k.pal.w, 286, 's pal'); near(k.tl.h, 57, 's timeline');
    assert.equal(k.groups.ovx, 'hidden'); assert.equal(k.ssc.ovx, 'visible');
    separate(k.cube, k.pal, 's cube/pal'); separate(k.nav, k.tl, 's nav/timeline');
    assertNoPageErrors(errors, 'responsive desktop');
    await page.context().close();

    const phone = await touchPage(browser), p = phone.page;
    await p.goto(base, { waitUntil: 'networkidle' });
    await atFusionEditor(p, await createFusionPart(p, 'Responsive phone'), 0);
    const ps = await measure(p, P), b = ps.b;
    assert.equal(ps.scroll, 0);
    near(b.qb.h, 92, 'p qb'); near(b.rb.h, 132, 'p ribbon'); near(b.tabs.h, 44, 'p tabs');
    assert.equal(b.groups.ovx, 'auto'); assert.ok(b.groups.sw > b.groups.w, 'phone ribbon scrolls');
    assert.ok(!b.ws || b.ws.display === 'none' || b.ws.w < 1, 'phone hides desktop workspace switcher');
    assert.ok(!b.settings || b.settings.display === 'none' || b.settings.w < 1, 'phone settings launcher hidden');
    assert.ok(b.cube.w >= 100 && b.cube.w <= 130 && b.cube.right <= ps.vw && b.cube.top >= 0, 'phone cube compact and on screen');
    assert.deepEqual(await small(p, T), []);
    const toggle = p.locator('.live-tree > header button').first();
    assert.equal(await toggle.getAttribute('aria-label'), 'Развернуть обозреватель');
    await toggle.click(); await p.locator('.live-tree-body').waitFor(); await p.waitForTimeout(150);
    const tb = (await measure(p, { tree: '.live-tree', body: '.live-tree-body', cube: '.live-viewcube' })).b;
    assert.ok(tb.tree.w >= 200 && tb.tree.w <= 260, `phone tree width ${tb.tree.w}`);
    assert.ok(tb.body.sw <= tb.body.w + 1, 'phone tree does not overflow');
    const treeCheck = await p.evaluate(() => {
      const rows = [...document.querySelectorAll('.live-tree .tree-row')], labels = [...document.querySelectorAll('.live-tree .tree-label')];
      return { clipped: labels.concat(rows).filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && el.scrollWidth > el.clientWidth + 1; }).length, rows: rows.filter((el) => el.getBoundingClientRect().height > 0).map((el) => el.getBoundingClientRect().height) };
    });
    assert.equal(treeCheck.clipped, 0, 'phone tree labels stay readable');
    assert.ok(treeCheck.rows.length > 0 && treeCheck.rows.every((h) => h >= 43.5), 'phone tree rows 44px');
    separate(tb.cube, tb.tree, 'p cube/tree');
    await toggle.click();
    await p.locator('.cube-menu-button').click();
    const cm = (await measure(p, { m: '.cube-menu' })).b.m;
    assert.ok(cm && cm.left >= 0 && cm.right <= 390 && cm.bottom <= 844, 'phone cube menu fits');
    await p.keyboard.press('Escape');
    await createFusionXYSketch(p); await p.waitForTimeout(250);
    const qs = await measure(p, P), q = qs.b;
    assert.equal(qs.scroll, 0); near(q.qb.h, 92, 'ps qb');
    assert.equal(q.ssc.ovx, 'auto'); assert.ok(q.ssc.sw > q.ssc.w, 'phone sketch ribbon scrolls');
    assert.ok(q.pal && q.pal.left >= 0 && q.pal.right <= 390 && q.pal.bottom <= 844, 'phone palette fits');
    near(q.cube.w, 104, 'ps cube');
    separate(q.cube, q.pal, 'ps cube/pal'); separate(q.pal, q.nav, 'ps pal/nav'); separate(q.pal, q.tl, 'ps pal/tl');
    separate(q.toast, q.pal, 'ps toast/pal'); separate(q.nav, q.tl, 'ps nav/tl');
    assert.ok(q.toast.bottom <= q.nav.top + 1, 'phone toast above navigation');
    const pal = await p.evaluate(() => { const sc = document.querySelector('.sketch-palette-scroll'), f = document.querySelector('.live-sketch-palette footer button'), r = f?.getBoundingClientRect(); return sc ? { ovy: getComputedStyle(sc).overflowY, sh: sc.scrollHeight, ch: sc.clientHeight, f: r ? { w: r.width, h: r.height, top: r.top, bottom: r.bottom } : null } : null; });
    assert.ok(pal && pal.ovy === 'auto' && pal.sh > pal.ch, 'phone palette sections scroll');
    assert.ok(pal.f && pal.f.w >= 44 && pal.f.h >= 43.5 && pal.f.bottom <= q.pal.bottom + 1 && pal.f.top >= q.pal.top, 'phone finish action 44px in palette');
    assert.deepEqual(await small(p, T), []);
    assertNoPageErrors(phone.errors, 'responsive phone');
    await phone.context.close();
    console.log('  ✓ Fusion responsive shell');
  } finally { await browser.close(); }
}

main().catch((error) => { console.error(error); process.exit(1); });
