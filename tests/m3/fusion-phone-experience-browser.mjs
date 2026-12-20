import assert from 'node:assert/strict'; const A = assert;
import { activateFusionArc as arcOn, activateFusionCircle as circleOn, assertNoPageErrors as noErr, atFusionEditor as at, cancelFusionArc as arcOff, cancelFusionCircle as circleOff, createFusionPart as part, createFusionXYSketch as sketch, launchFusionBrowser } from './FusionBrowserHarness.mjs';
const base = process.env.ASA_CAD_SHELL_URL ?? 'http://127.0.0.1:8090/';
const PH = [[390, 844], [360, 800], [320, 568], [844, 390], [568, 320], [768, 1024]];
const TS = '.live-quickbar :is(button,select),.live-tabs button,.live-tool,.live-group-title,.live-tree button,.live-navigation>button,.live-timeline button,.live-sketch-palette button,.live-parameters :is(button,input,select),.live-search,.live-search-results button,.cube-home,.cube-roll button,.cube-menu-button,.cube-adjacent button,.live-nav-menu :is(label,button,input)';
const LP = (id) => `.live-parameters[data-command="${id}"]`;
const PC = LP('sketch.circle'), PS = LP('part.sketch.create');
const inV = (r, vw, vh, m) => { A.ok(r, m); A.ok(r.l >= -1 && r.t >= -1 && r.r <= vw + 1 && r.b <= vh + 1, m); };
const no = (a, b, m) => { if (!a || !b || a.w < 1 || b.w < 1) return; const x = Math.min(a.r, b.r) - Math.max(a.l, b.l), y = Math.min(a.b, b.b) - Math.max(a.t, b.t); A.ok(x <= 0 || y <= 0, m); };
async function check(p, m, [w, h]) {
const phone = w < 600 || w > h;
const r = await p.evaluate(({ ts, phone }) => {
const R = (e) => e.getBoundingClientRect(), S = (e) => getComputedStyle(e);
const G = (s) => { const e = document.querySelector(s); if (!e) return null; const r = R(e), c = S(e); return r.width < 1 || r.height < 1 || c.display === 'none' || c.visibility === 'hidden' ? null : { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
const b = Object.fromEntries(['.live-quickbar', '.live-ribbon', '.live-tree', '.live-viewcube', '.live-navigation', '.live-timeline', '.live-toast', '.live-parameters:not(.live-parameters-embedded)', '.live-sketch-palette', '.live-brand', '.live-document'].map((s) => [s, G(s)]));
const bad = [];
for (const e of document.querySelectorAll(ts)) {
const r = R(e), c = S(e);
if (r.width < 1 || r.height < 1 || c.display === 'none' || c.visibility === 'hidden' || e.closest('[hidden]')) continue;
const n = phone && e.matches('.live-sketch-palette footer button,.live-parameters footer button,.live-tool') ? 47.5 : 43.5;
if (r.width < n || r.height < n || (phone && e.matches('input,select') && parseFloat(c.fontSize) < 16)) bad.push(e.className || e.tagName);
}
for (const ps of ['.live-parameters:not(.live-parameters-embedded)', '.live-sketch-palette']) {
const e = document.querySelector(ps); if (!e) continue; const q = R(e);
if (q.width < 1 || S(e).display === 'none') continue;
const fb = [...e.querySelectorAll('footer button')].filter((x) => { const r = R(x), c = S(x); return r.width > 0 && r.height > 0 && c.display !== 'none' && !x.closest('[hidden]'); });
if (!fb.length && !e.matches('.live-parameters[data-command="part.sketch.create"]')) bad.push(ps + ':nofoot');
for (const x of fb) { const r = R(x); if (r.width < 43.5 || r.height < 43.5 || r.top < q.top - 1 || r.bottom > q.bottom + 1 || r.left < q.left - 1 || r.right > q.right + 1) bad.push(ps + ':foot'); }
}
const icons = [...document.querySelectorAll('.live-timeline-playback button')].map((btn) => { const br = R(btn), sr = btn.querySelector('svg')?.getBoundingClientRect(); return sr ? [sr.width, sr.height, sr.left >= br.left - 1, sr.right <= br.right + 1, sr.top >= br.top - 1, sr.bottom <= br.bottom + 1] : null; });
return { vw: innerWidth, vh: innerHeight, over: document.documentElement.scrollWidth - innerWidth, b, bad, icons };
}, { ts: TS, phone });
A.equal(r.over, 0, m + ' overflow'); A.deepEqual(r.bad, [], m + ' controls');
A.ok(r.icons.length === 5 && r.icons.every((i) => i && i[0] >= 12 && i[1] >= 12 && i[0] <= 30 && i[1] <= 30 && i[2] && i[3] && i[4] && i[5]), m + ' timeline playback icons contained ' + JSON.stringify(r.icons));
if (phone) { const q = w > h ? [48, 48] : [92, 56]; A.equal(Math.round(r.b['.live-quickbar'].h), q[0], m); A.equal(Math.round(r.b['.live-ribbon'].h), q[1], m); }
const x = r.b; inV(x['.live-navigation'], r.vw, r.vh, m); inV(x['.live-timeline'], r.vw, r.vh, m);
for (const s of ['.live-viewcube', '.live-tree']) if (x[s]) inV(x[s], r.vw, r.vh, m);
no(x['.live-navigation'], x['.live-timeline'], m); no(x['.live-tree'], x['.live-viewcube'], m);
for (const s of ['.live-parameters:not(.live-parameters-embedded)', '.live-sketch-palette']) {
const q = x[s]; if (!q) continue; inV(q, r.vw, r.vh, m);
for (const o of [x['.live-navigation'], x['.live-timeline'], x['.live-viewcube'], x['.live-tree'], x['.live-toast']]) no(q, o, m);
}
no(x['.live-timeline'], x['.live-toast'], m);
return r;
}
async function flow(browser, size, arc) {
const [w, h] = size, m = `${w}x${h}`;
const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const p = await ctx.newPage(); p.setDefaultTimeout(20_000); const L = p.locator.bind(p), errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto(base, { waitUntil: 'networkidle' }); await at(p, await part(p, 'P ' + m), 0);
let s = await check(p, m, size);
A.ok(s.b['.live-brand'] && s.b['.live-document'].w > 40, m);
const tg = L('.live-tree > header button').first(); A.equal(await tg.getAttribute('aria-label'), 'Развернуть обозреватель', m);
await tg.click(); await L('.live-tree-body').waitFor();
s = await check(p, m, size);
A.ok(s.b['.live-tree'].w >= 220 && s.b['.live-tree'].h >= 180 && (!s.b['.live-viewcube'] || s.b['.live-tree'].r <= s.b['.live-viewcube'].l), m);
no(s.b['.live-navigation'], s.b['.live-tree'], m + ' navigation/tree');
no(s.b['.live-timeline'], s.b['.live-tree'], m + ' timeline/tree');
const tr = await p.evaluate(() => [Math.min(...[...document.querySelectorAll('.live-tree .tree-row')].filter((e) => e.offsetHeight).map((e) => e.offsetHeight)), [...document.querySelectorAll('.live-tree .tree-label')].filter((e) => e.offsetWidth && e.scrollWidth > e.clientWidth + 1).length]); A.ok(tr[0] >= 43.5 && tr[1] === 0, m + ' tree rows/labels');
await L('.live-tree > header button').first().click(); await L('.live-tree-body').waitFor({ state: 'detached' });
await L('.live-top [data-command-id="part.sketch.create"]').click(); await L(PS).waitFor(); await check(p, m, size);
await p.keyboard.press('Escape'); await L(PS).waitFor({ state: 'detached' });
await sketch(p); await check(p, m, size);
if(w<600 && h>w && h<=740)await p.getByRole('button',{name:'Развернуть палитру эскиза'}).tap();
if (w < 600 || w > h) A.ok(await p.evaluate(() => { const s = document.querySelector('.live-sketch-palette .sketch-palette-scroll'), c = getComputedStyle(document.querySelector('.live-quickbar')); return getComputedStyle(s).overflowY === 'auto' && s.scrollHeight > s.clientHeight && c.backgroundColor === 'rgb(245, 245, 245)' && c.borderBottomWidth === '1px' && [...document.querySelectorAll('.live-sketch-tool-slot')].filter((e) => e.offsetWidth).every((e) => { const r = e.getBoundingClientRect(); return Math.round(r.width) === 48 && Math.round(r.height) === 48; }); }), m);
const ci = L('.live-sketch-ribbon [data-native-command="CircleCenterRadius"][data-command-id="sketch.circle"]');
A.equal(await ci.isEnabled(), true, m); await ci.scrollIntoViewIfNeeded(); await ci.click();
await L(PC).waitFor(); await L('[data-testid="cad-sketch-interaction"][data-tool="circle"]').waitFor(); await check(p, m, size);
const dx = L(PC + ' [data-circle-field="diameter"]'); await dx.fill('24'); A.equal(await dx.inputValue(), '24', m); await circleOff(p);
if (arc) { await arcOn(p); await check(p, m, size); await arcOff(p); }
noErr(errs, m); await ctx.close();
}
async function rotate(browser) {
const c = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const r = await c.newPage(); r.setDefaultTimeout(20_000); const L = r.locator.bind(r), e2 = []; r.on('pageerror', (e) => e2.push(e.message));
await r.goto(base, { waitUntil: 'networkidle' }); await at(r, await part(r, 'Phone rotate'), 0); await sketch(r); await circleOn(r);
for (const size of [[844, 390], [390, 844]]) {
await r.setViewportSize({ width: size[0], height: size[1] }); await r.waitForTimeout(220); await check(r, 'rotate ' + size.join('x'), size);
A.equal(await L('.live-workarea').getAttribute('data-active-command'), 'sketch.circle', 'rotate');
await L('[data-testid="cad-sketch-interaction"][data-tool="circle"]').waitFor();
}
await circleOff(r); noErr(e2, 'rotate'); await c.close();
}
const browser = await launchFusionBrowser();
try {
for (const s of PH) await flow(browser, s, s[0] === 390 || (s[0] === 568 && s[1] === 320) || s[1] === 1024);
await rotate(browser);
console.log('  ✓ Fusion phone experience');
} finally { await browser.close(); }
