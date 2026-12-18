import assert from 'node:assert/strict';
import {activateFusionArc, assertNoPageErrors, cancelFusionArc, createFusionPart, createFusionXYSketch,
launchFusionBrowser, newFusionPage} from './FusionBrowserHarness.mjs';
const base = process.env.ASA_CAD_SHELL_URL??'http://127.0.0.1:8090/';
const all=(a,b)=>assert.deepEqual(a,b);
const near=(a,b,t=0.5)=>assert.ok(Math.abs(a-b)<=t,`expected ${b}, got ${a}`);
const read = (page, sels) => page.evaluate(sels => Object.fromEntries(Object.entries(sels).map(([k, s]) => {
const e = document.querySelector(s); if (!e) return [k, null];
const c = getComputedStyle(e), r = e.getBoundingClientRect();
return [k, { w: r.width, h: r.height, r: r.right, bg: c.backgroundColor, img: c.backgroundImage, bd: c.borderTopColor,
bt: c.borderBottomColor, rd: c.borderTopLeftRadius, sh: c.boxShadow, fg: c.color, fs: c.fontSize, fw: c.fontWeight,
pd: c.padding, gp: c.gap, ap: c.appearance, cu: c.cursor, tt: c.textTransform, mw: c.minWidth, pe: c.pointerEvents }];
})), sels);
const shadow = /rgba\(0, 0, 0/;
const browser = await launchFusionBrowser();
try {
const { page, errors } = await newFusionPage(browser);
await page.goto(base, { waitUntil: 'networkidle' });
await createFusionPart(page, 'Panels parity');
await page.waitForTimeout(150);
all(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
await page.locator('.live-top [data-command-id="part.sketch.create"]').click();
const dialog = page.locator('.live-parameters[data-command="part.sketch.create"]');
await dialog.waitFor();
const d = await read(page, { p: '.live-parameters.live-create-sketch-hint', hd: '.live-parameters>header',
n: '.live-parameters .live-param-note' });
all([d.p.bg, d.p.bd, d.p.rd, d.p.sh], ['rgb(255, 255, 255)', 'rgb(166, 166, 166)', '1px', 'none']);
assert.ok(d.p.w < 300, `compact blueprint prompt width ${d.p.w}`);
near(d.p.h, 20, 1.5); assert.equal(d.hd, null, 'no modal header on create sketch prompt');
all([d.n.fs, d.n.fg, d.n.pe], ['12px', 'rgb(31, 31, 31)', 'none']);
const hint = await dialog.evaluate((el) => ({
  cls: el.className,
  role: el.getAttribute('role'),
  select: el.querySelectorAll('select, .live-commit, footer, button').length,
  notes: [...el.querySelectorAll('.live-param-note')].map((note) => [note.textContent, getComputedStyle(note).display]),
  toast: getComputedStyle(document.querySelector('.live-toast')).display,
}));
all([hint.select, hint.role], [0, 'status']);
assert.match(hint.cls, /live-create-sketch-hint/);
all(hint.notes, [['Выберите плоскость или плоскую грань', 'block'], ['Эскиз создастся сразу. Esc отменяет команду.', 'none']]);
assert.equal(hint.toast, 'none', 'create prompt replaces command toast');
await page.keyboard.press('Escape'); await dialog.waitFor({ state: 'detached' });
await page.locator('.live-group-title').first().click();
const menu = page.locator('.live-menu').first(); await menu.waitFor();
const m = await read(page, { me: '.live-menu', bt: '.live-menu button' });
all([m.me.bg, m.me.bd, m.me.rd, m.me.pd, m.bt.fs], ['rgb(253, 253, 253)', 'rgb(174, 179, 182)', '2px', '4px 0px', '12px']);
assert.match(m.me.sh, shadow); near(m.bt.h, 26);
const first = menu.locator('button:not(:disabled)').first(); await first.hover();
all(await first.evaluate(e => { const c = getComputedStyle(e); return [c.backgroundColor, c.color]; }),
['rgb(223, 238, 247)', 'rgb(23, 56, 75)']);
await page.keyboard.press('Escape'); await menu.waitFor({ state: 'detached' });
const search = page.locator('.live-search');
await search.fill('эск');
const results = page.locator('.live-search-results'); await results.waitFor();
const sr = await read(page, { b: '.live-search-results', bt: '.live-search-results button' });
all([sr.b.bg, sr.b.bd, sr.b.mw], ['rgb(253, 253, 253)', 'rgb(174, 179, 182)', '270px']); near(sr.bt.h, 27);
await search.fill(''); await results.waitFor({ state: 'detached' });
const sc = await page.locator('.live-scene').boundingBox();
await page.mouse.click(sc.x + sc.width / 2, sc.y + sc.height / 2, { button: 'right' });
const marking = page.locator('.live-marking'); await marking.waitFor();
const mk = await read(page, { sl: '.marking-slot', li: '.marking-list', ro: '.marking-list button:not(:disabled)' });
all([mk.sl.bd, mk.sl.rd, mk.li.bg, mk.li.bd, mk.li.rd, mk.li.pd],
['rgb(179, 184, 187)', '3px', 'rgb(253, 253, 253)', 'rgb(174, 179, 182)', '2px', '4px 0px']);
assert.match(mk.sl.img, /linear-gradient/); assert.match(mk.sl.sh, shadow); assert.ok(mk.sl.h >= 25.5 && mk.sl.h <= 40); assert.ok(mk.ro.h >= 25.5 && mk.ro.h <= 40);
const ms = marking.locator('.marking-slot:not(:disabled)').first(); await ms.hover();
const mh = await ms.evaluate(e => { const c = getComputedStyle(e); return [c.borderTopColor, c.backgroundImage]; });
all(mh[0], 'rgb(120, 174, 204)'); assert.match(mh[1], /linear-gradient/);
await page.keyboard.press('Escape'); await marking.waitFor({ state: 'detached' });
await page.locator('.live-navigation button[aria-haspopup="dialog"]').nth(1).click();
const nav = page.locator('.live-nav-menu'); await nav.waitFor();
const nv = await read(page, { me: '.live-nav-menu', st: '.live-nav-menu strong', inp: '.live-nav-menu input[type=number]', cl: '.live-nav-close' });
all([nv.me.bg, nv.me.bd, nv.me.rd, nv.me.pd, nv.me.gp, nv.st.bt, nv.inp.rd],
['rgb(253, 253, 253)', 'rgb(182, 188, 192)', '2px', '9px 11px', '5px', 'rgb(227, 230, 232)', '2px']);
assert.match(nv.me.sh, shadow); near(nv.inp.h, 24); near(nv.cl.h, 25);
await nav.locator('.live-nav-close').click(); await nav.waitFor({ state: 'detached' });
await page.locator('.cube-menu-button').click();
const cb = page.locator('.cube-menu .cube-menu-branch > button').first(); await cb.click();
await page.mouse.move(10, 300);
all(await cb.evaluate(e => getComputedStyle(e).backgroundColor), 'rgb(228, 238, 245)');
await page.keyboard.press('Escape'); await page.locator('.cube-menu').waitFor({ state: 'detached' });
await createFusionXYSketch(page); await page.waitForTimeout(200);
const p = await read(page, { p: '.live-sketch-palette', hd: '.live-sketch-palette>header', t: '.live-sketch-palette>header strong',
sh: '.sketch-palette-section-heading', ro: '.sketch-palette-native-row', tg: '.sketch-palette-toggle>input',
ft: '.sketch-palette-content>footer', fi: '.sketch-palette-content>footer button' });
all([p.p.w, p.p.bg, p.p.bd], [286, 'rgb(245, 245, 245)', 'rgb(226, 226, 226)']);
near(p.hd.h, 27); all([p.hd.bg, p.t.fs], ['rgb(247, 247, 247)', '12px']);
near(p.sh.h, 36); near(p.ro.h, 34.5);
all([p.tg.w, p.tg.h, p.tg.bg, p.tg.rd], [15, 15, 'rgb(127, 134, 138)', '1px']);
near(p.ft.h, 42); assert.ok(p.fi.w >= 131.5 && p.fi.w <= 160); near(p.fi.h, 27); near(p.p.r - p.fi.r, 15);
assert.match(p.fi.img, /linear-gradient/);
await activateFusionArc(page); await page.waitForTimeout(150);
const e = await read(page, { rt: '.live-parameters-embedded', hd: '.live-parameters-embedded>header',
bd: '.live-parameters-embedded .live-param-body', ro: '.live-parameters-embedded .live-param-row',
inp: '.live-parameters-embedded input', ft: '.live-parameters-embedded>footer',
ok: '.live-parameters-embedded .live-commit', no: '.live-parameters-embedded>footer button:not(.live-commit)' });
all([e.rt.rd, e.rt.sh, e.rt.bg, e.inp.rd], ['0px', 'none', 'rgba(0, 0, 0, 0)', '2px']);
near(e.hd.h, 36); all([e.bd.pd, e.ft.pd], ['0px 4px 6px', '5px 4px 8px']); near(e.ro.h, 34.5);
all(e.ok.fg, 'rgb(167, 172, 176)'); assert.notEqual(e.no.bd, e.ok.bd);
const field = page.locator('.live-parameters-embedded [data-arc-field="x"]');
await field.fill('-'); await field.press('Enter');
const err = page.locator('.live-parameters-embedded .live-param-error'); await err.waitFor();
const er = await err.evaluate(n => { const c = getComputedStyle(n), b = getComputedStyle(n, '::before');
return [c.backgroundColor, c.borderLeftColor, c.color, c.fontSize, b.content, b.backgroundColor]; });
all(er, ['rgb(253, 240, 238)', 'rgb(200, 85, 77)', 'rgb(140, 47, 39)', '11.5px', '"!"', 'rgb(200, 85, 77)']);
all(await field.evaluate(n => { const c = getComputedStyle(n); return [n.getAttribute('aria-invalid'), c.borderTopColor, c.backgroundColor]; }),
['true', 'rgb(207, 117, 107)', 'rgb(255, 246, 244)']);
await cancelFusionArc(page);
all(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
assertNoPageErrors(errors, 'fusion panels parity');
console.log('  ✓ Fusion desktop panels, palette, menus and HUD parity');
} finally {
await browser.close();
}
