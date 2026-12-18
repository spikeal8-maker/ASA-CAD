import assert from 'node:assert/strict';
import { activateFusionCircle, assertNoPageErrors, atFusionEditor, cancelFusionCircle, createFusionPart, createFusionXYSketch, launchFusionBrowser, newFusionPage } from './FusionBrowserHarness.mjs';

const base = process.env.ASA_CAD_SHELL_URL ?? 'http://127.0.0.1:8090/';
const D = { qb: '.live-quickbar', rb: '.live-ribbon', ws: '.live-workspace', tabs: '.live-tabs', groups: '.live-groups', tree: '.live-tree', cube: '.live-viewcube', nav: '.live-navigation', tl: '.live-timeline' };
const P = { ...D, pal: '.live-sketch-palette', ssc: '.live-sketch-scroll', toast: '.live-toast', settings: '.mobile-ui-settings-launcher' };
const T = ['.live-quickbar button', '.live-tabs button', '.live-tool', '.live-tree button', '.live-navigation > button', '.live-timeline button', '.cube-home', '.cube-roll button', '.cube-menu-button', '.cube-adjacent button', '.live-sketch-palette button', '.live-parameters button', '.live-parameters input', '.live-parameters select'];
const N = (a, e, m) => assert.ok(Math.abs(a - e) <= 1, `${m}: ${a} != ${e}`);
const S = (a, b, m) => { if (!a || !b) return; const x = Math.min(a.right, b.right) - Math.max(a.left, b.left), y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top); assert.ok(x <= 0 || y <= 0, `${m} overlap ${Math.round(x)}x${Math.round(y)}`); };
async function M(p, map) {
  return p.evaluate((map) => {
    const box = (s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(), c = getComputedStyle(e); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height, sw: e.scrollWidth, ovx: c.overflowX }; };
    return { vw: innerWidth, scroll: document.documentElement.scrollWidth - innerWidth, b: Object.fromEntries(Object.entries(map).map(([k, s]) => [k, box(s)])) };
  }, map);
}
async function small(p, sels) {
  return p.evaluate((sels) => { const bad = []; for (const s of sels) for (const e of document.querySelectorAll(s)) { const r = e.getBoundingClientRect(); if (r.width > 0 && r.height > 0 && (r.width < 43.5 || r.height < 43.5)) bad.push(`${s}:${Math.round(r.width)}x${Math.round(r.height)}`); } return bad; }, sels);
}

async function main() {
  const browser = await launchFusionBrowser();
  try {
    const { page, errors } = await newFusionPage(browser);
    await page.goto(base, { waitUntil: 'networkidle' });
    await atFusionEditor(page, await createFusionPart(page, 'Responsive desktop'), 0);
    const full = await M(page, D), s = full.b;
    assert.equal(full.scroll, 0, 'd scroll');
    N(s.qb.h, 31, 'd qb'); N(s.rb.h, 84, 'd rb'); N(s.ws.w, 108, 'd ws w'); N(s.ws.h, 60, 'd ws h'); N(s.tabs.h, 24, 'd tabs');
    N(s.tree.w, 343, 'd tree'); N(s.cube.w, 132, 'd cube w'); N(s.cube.h, 139, 'd cube h'); N(s.tl.h, 57, 'd tl');
    await createFusionXYSketch(page);
    const sf = await M(page, { ...D, pal: '.live-sketch-palette', ssc: '.live-sketch-scroll' }), k = sf.b;
    assert.equal(sf.scroll, 0, 's scroll');
    N(k.qb.h, 31, 's qb'); N(k.rb.h, 84, 's rb'); N(k.ws.w, 108, 's ws w'); N(k.ws.h, 60, 's ws h'); N(k.cube.w, 110, 's cube w'); N(k.cube.h, 116, 's cube h'); N(k.pal.w, 286, 's pal'); N(k.tl.h, 57, 's tl');
    assert.equal(k.ssc.ovx, 'visible', 's scroll');
    assertNoPageErrors(errors, 'responsive desktop');
    await page.context().close();

    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const p = await context.newPage(); p.setDefaultTimeout(20_000);
    const phoneErrors = []; p.on('pageerror', (e) => phoneErrors.push(e.message));
    await p.goto(base, { waitUntil: 'networkidle' });
    await atFusionEditor(p, await createFusionPart(p, 'Responsive phone'), 0);
    await p.locator('.live-quickbuttons [data-command-id="system.save"]').click();
    await p.locator('.live-top [data-command-id="part.sketch.create"]').click();
    const panelSel = '.live-parameters[data-command="part.sketch.create"]';
    await p.locator(panelSel).waitFor();
    const z = (await M(p, { p: panelSel, t: '.live-toast', n: '.live-navigation', l: '.live-timeline' })).b;
    assert.ok(z.p && z.p.bottom <= 844, 'p panel');
    const toastHidden = await p.locator('.live-toast').evaluate((n) => getComputedStyle(n).display === 'none' || n.getBoundingClientRect().height < 1);
    assert.equal(toastHidden, true, 'p toast hidden during create');
    S(z.p, z.t, 'p panel/toast'); S(z.p, z.n, 'p panel/nav'); S(z.p, z.l, 'p panel/tl');
    assert.deepEqual(await small(p, T), [], 'p panel small');
    await p.keyboard.press('Escape');
    await p.locator(panelSel).waitFor({ state: 'detached' });
    const pf = await M(p, P), b = pf.b;
    assert.equal(pf.scroll, 0, 'p scroll');
    N(b.qb.h, 92, 'p qb'); N(b.tabs.h, 44, 'p tabs');
    assert.equal(b.groups.ovx, 'auto', 'p groups'); assert.ok(b.groups.sw > b.groups.w, 'p scroll');
    assert.ok(!b.ws || b.ws.w < 1, 'p ws');
    assert.ok(!b.settings || b.settings.w < 1, 'p settings');
    assert.ok(b.cube.w >= 100 && b.cube.w <= 130 && b.cube.right <= pf.vw && b.cube.top >= 0, 'p cube');
    assert.deepEqual(await small(p, T), [], 'p small');
    const tg = p.locator('.live-tree > header button').first();
    assert.equal(await tg.getAttribute('aria-label'), 'Развернуть обозреватель', 'p tree closed');
    await tg.click(); await p.locator('.live-tree-body').waitFor(); await p.waitForTimeout(150);
    const tb = (await M(p, { tree: '.live-tree', cube: '.live-viewcube' })).b;
    assert.ok(tb.tree.w >= 200 && tb.tree.w <= 260, `p tree ${tb.tree.w}`);
    const tc = await p.evaluate(() => { const rows = [...document.querySelectorAll('.live-tree .tree-row')]; return { clip: [...document.querySelectorAll('.live-tree .tree-label')].filter((e) => e.getBoundingClientRect().width > 0 && e.scrollWidth > e.clientWidth + 1).length, min: Math.min(...rows.map((e) => e.getBoundingClientRect().height)) }; });
    assert.equal(tc.clip, 0, 'p clip'); assert.ok(tc.min >= 43.5, 'p rows');
    S(tb.cube, tb.tree, 'p cube/tree');
    await tg.click();
    await createFusionXYSketch(p); await p.waitForTimeout(250);
    const qs = await M(p, P), q = qs.b;
    assert.equal(qs.scroll, 0, 'ps scroll');
    assert.equal(q.ssc.ovx, 'auto', 'ps ribbon'); assert.ok(q.ssc.sw > q.ssc.w, 'ps scroll');
    assert.ok(q.pal && q.pal.left >= 0 && q.pal.right <= 390 && q.pal.bottom <= 844, 'ps pal fit');
    assert.ok(q.toast, 'ps toast'); N(q.cube.w, 104, 'ps cube');
    S(q.cube, q.pal, 'ps c/p'); S(q.pal, q.nav, 'ps p/n'); S(q.pal, q.tl, 'ps p/t'); S(q.toast, q.pal, 'ps t/p'); S(q.nav, q.tl, 'ps n/t');
    assert.ok(q.toast.bottom <= q.nav.top + 1, 'ps toast/nav');
    const pa = await p.evaluate(() => { const s = document.querySelector('.sketch-palette-scroll'), f = document.querySelector('.live-sketch-palette footer button'), r = f?.getBoundingClientRect(); return s ? { ov: getComputedStyle(s).overflowY, sh: s.scrollHeight, ch: s.clientHeight, f: r ? { w: r.width, h: r.height, top: r.top, bottom: r.bottom } : null } : null; });
    assert.ok(pa && pa.ov === 'auto' && pa.sh > pa.ch, 'ps pal scroll');
    assert.ok(pa.f && pa.f.w >= 44 && pa.f.h >= 43.5 && pa.f.bottom <= q.pal.bottom + 1 && pa.f.top >= q.pal.top, 'ps finish');
    assert.deepEqual(await small(p, T), [], 'ps small');
    await activateFusionCircle(p); await p.waitForTimeout(150);
    assert.deepEqual(await small(p, T), [], 'ps circle small');
    await cancelFusionCircle(p);
    await p.setViewportSize({ width: 768, height: 1024 }); await p.waitForTimeout(200);
    const tf = await M(p, { qb: D.qb, tabs: D.tabs, pal: P.pal, cube: D.cube }), v = tf.b;
    assert.equal(tf.scroll, 0, 't scroll'); N(v.qb.h, 92, 't qb'); N(v.tabs.h, 44, 't tabs'); N(v.cube.w, 104, 't cube');
    assert.ok(v.pal.w <= 420 && v.pal.left >= 0 && v.pal.right <= 768, 't pal');
    assert.deepEqual(await small(p, T), [], 't small');
    assertNoPageErrors(phoneErrors, 'responsive phone');
    await context.close();
    console.log('  ✓ Fusion responsive shell');
  } finally { await browser.close(); }
}

main().catch((error) => { console.error(error); process.exit(1); });
