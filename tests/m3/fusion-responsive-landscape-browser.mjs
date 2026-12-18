import assert from 'node:assert/strict';
import { activateFusionCircle, assertNoPageErrors, atFusionEditor, cancelFusionCircle, createFusionPart, createFusionXYSketch, launchFusionBrowser } from './FusionBrowserHarness.mjs';

const base = process.env.ASA_CAD_SHELL_URL ?? 'http://127.0.0.1:8090/';
const T = ['.live-quickbar button', '.live-tabs button', '.live-tool', '.live-tree button', '.live-navigation > button', '.live-timeline button', '.cube-home', '.cube-roll button', '.cube-menu-button', '.cube-adjacent button', '.live-sketch-palette button', '.live-parameters button', '.live-parameters input', '.live-parameters select'];
const S = (a, b, m) => { if (!a || !b || a.w < 1 || b.w < 1) return; const x = Math.min(a.right, b.right) - Math.max(a.left, b.left), y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top); assert.ok(x <= 0 || y <= 0, m); };
async function layout(p, extra = {}) {
  return p.evaluate((extra) => {
    const sel = { work: '.live-workarea', tree: '.live-tree', cube: '.live-viewcube', nav: '.live-navigation', tl: '.live-timeline', toast: '.live-toast', par: '.live-parameters:not(.live-parameters-embedded)', pal: '.live-sketch-palette', palFinish: '.live-sketch-palette > .sketch-palette-content > footer button', parFoot: '.live-parameters:not(.live-parameters-embedded) > header', search: '.live-search', qbs: '.live-quickbuttons', ...extra };
    const b = (s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 0 && r.height > 0 && c.display !== 'none' && c.visibility !== 'hidden' ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height, sw: e.scrollWidth, cw: e.clientWidth } : null; };
    return { vw: innerWidth, vh: innerHeight, scroll: document.documentElement.scrollWidth - innerWidth, b: Object.fromEntries(Object.entries(sel).map(([k, s]) => [k, b(s)])) };
  }, extra);
}
async function small(p) {
  return p.evaluate((sels) => { const bad = []; for (const s of sels) for (const e of document.querySelectorAll(s)) { const r = e.getBoundingClientRect(); if (r.width > 0 && r.height > 0 && (r.width < 43.5 || r.height < 43.5)) bad.push(`${s}:${Math.round(r.width)}x${Math.round(r.height)}`); } return bad; }, T);
}
const inside = (r, vw, vh, m) => { assert.ok(r, m); assert.ok(r.left >= -1 && r.top >= -1 && r.right <= vw + 1 && r.bottom <= vh + 1, m); };
const noHudOverlap = (b, m) => { S(b.par, b.cube, m + ' par/cube'); S(b.par, b.tree, m + ' par/tree'); S(b.pal, b.cube, m + ' pal/cube'); S(b.pal, b.tree, m + ' pal/tree'); };

async function landscape(browser) {
  const context = await browser.newContext({ viewport: { width: 568, height: 521 }, isMobile: true, hasTouch: true });
  const p = await context.newPage();
  const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(base, { waitUntil: 'networkidle' });
  await atFusionEditor(p, await createFusionPart(p, 'Responsive landscape'), 0);
  const d = (await layout(p)).b;
  assert.ok(Math.abs(d.work.top - 96) < 2 && d.work.h >= 250, `land work ${JSON.stringify(d.work)}`);
  await p.locator('.live-top [data-command-id="part.sketch.create"]').click();
  await p.locator('.live-parameters[data-command="part.sketch.create"]').waitFor();
  let x = await layout(p), b = x.b;
  assert.equal(x.scroll, 0, 'land sheet scroll'); inside(b.par, x.vw, x.vh, 'land par'); assert.ok(b.parFoot && b.parFoot.top >= b.par.top && b.parFoot.bottom <= b.par.bottom + 1, 'land par header');
  S(b.par, b.nav, 'land par/nav'); S(b.par, b.tl, 'land par/tl'); S(b.par, b.toast, 'land par/toast'); noHudOverlap(b, 'land sheet');
  assert.deepEqual(await small(p), [], 'land sheet small');
  await p.locator('.live-parameters[data-command="part.sketch.create"] > header button[aria-label="Отменить команду"]').click();
  await p.locator('.live-parameters[data-command="part.sketch.create"]').waitFor({ state: 'detached' });
  await createFusionXYSketch(p); await p.waitForTimeout(200);
  for (const [w, h] of [[844, 390], [844, 521], [768, 600], [568, 521], [568, 320]]) {
    await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(180);
    x = await layout(p); b = x.b;
    assert.equal(x.scroll, 0, `${w}x${h} scroll`); inside(b.pal, x.vw, x.vh, `${w}x${h} pal`); assert.ok(b.pal.h >= 170, `${w}x${h} pal h ${b.pal.h}`);
    inside(b.palFinish, x.vw, x.vh, `${w}x${h} finish`); assert.ok(b.palFinish.top >= b.pal.top && b.palFinish.bottom <= b.pal.bottom + 1 && b.palFinish.h >= 43.5, `${w}x${h} finish inside`);
    S(b.pal, b.nav, `${w}x${h} pal/nav`); S(b.pal, b.tl, `${w}x${h} pal/tl`); S(b.pal, b.toast, `${w}x${h} pal/toast`); noHudOverlap(b, `${w}x${h} pal`);
    assert.deepEqual(await small(p), [], `${w}x${h} pal small`);
    await activateFusionCircle(p); await p.waitForTimeout(120);
    assert.deepEqual(await small(p), [], `${w}x${h} circle small`);
    await cancelFusionCircle(p);
  }
  assertNoPageErrors(errors, 'responsive landscape');
  await context.close();
}

async function xsPhone(browser) {
  const context = await browser.newContext({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
  const p = await context.newPage();
  const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(base, { waitUntil: 'networkidle' });
  await atFusionEditor(p, await createFusionPart(p, 'Responsive xs'), 0);
  let x, b;
  for (const [w, h] of [[320, 568], [480, 640], [375, 667]]) {
    await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(180);
    if (w === 320) { x = await layout(p); b = x.b; assert.equal(x.scroll, 0, 'xs scroll'); S(b.search, b.qbs, 'xs search/quick'); inside(b.tree, x.vw, x.vh, 'xs tree'); assert.deepEqual(await small(p), [], 'xs idle small'); }
    await p.locator('.live-top [data-command-id="part.sketch.create"]').click();
    await p.locator('.live-parameters[data-command="part.sketch.create"]').waitFor();
    x = await layout(p); b = x.b;
    assert.equal(x.scroll, 0, `${w}x${h} sheet scroll`); inside(b.par, x.vw, x.vh, `${w}x${h} par`); assert.ok(b.parFoot && b.parFoot.top >= b.par.top && b.parFoot.bottom <= b.par.bottom + 1 && b.par.top >= b.work.top - 1, `${w}x${h} par fit`);
    S(b.par, b.tree, `${w}x${h} par/tree`); S(b.par, b.cube, `${w}x${h} par/cube`); S(b.par, b.toast, `${w}x${h} par/toast`); S(b.par, b.nav, `${w}x${h} par/nav`); S(b.par, b.tl, `${w}x${h} par/tl`);
    assert.deepEqual(await small(p), [], `${w}x${h} sheet small`);
    await p.locator('.live-parameters[data-command="part.sketch.create"] > header button[aria-label="Отменить команду"]').click();
    await p.locator('.live-parameters[data-command="part.sketch.create"]').waitFor({ state: 'detached' });
  }
  await createFusionXYSketch(p); await p.waitForTimeout(200);
  for (const [w, h] of [[480, 640], [375, 667], [320, 568]]) {
    await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(180);
    x = await layout(p); b = x.b;
    assert.equal(x.scroll, 0, `${w}x${h} pal scroll`); inside(b.pal, x.vw, x.vh, `${w}x${h} pal`); assert.ok(b.pal.top >= b.work.top - 1 && b.pal.h >= 190, `${w}x${h} pal ${JSON.stringify(b.pal)}`);
    inside(b.palFinish, x.vw, x.vh, `${w}x${h} finish`); assert.ok(b.palFinish.top >= b.pal.top && b.palFinish.bottom <= b.pal.bottom + 1, `${w}x${h} finish inside`);
    S(b.pal, b.toast, `${w}x${h} pal/toast`); S(b.pal, b.nav, `${w}x${h} pal/nav`); S(b.pal, b.tl, `${w}x${h} pal/tl`); noHudOverlap(b, `${w}x${h} pal`);
    assert.deepEqual(await small(p), [], `${w}x${h} pal small`);
    await activateFusionCircle(p); await p.waitForTimeout(120);
    assert.deepEqual(await small(p), [], `${w}x${h} circle small`);
    await cancelFusionCircle(p);
  }
  assertNoPageErrors(errors, 'responsive xs');
  await context.close();
}

async function main() {
  const browser = await launchFusionBrowser();
  try { await landscape(browser); await xsPhone(browser); console.log('  ✓ Fusion responsive landscape and xs phone'); }
  finally { await browser.close(); }
}
main().catch((error) => { console.error(error); process.exit(1); });
