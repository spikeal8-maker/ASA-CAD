import assert from 'node:assert/strict';
import { assertNoPageErrors, createFusionPart, createFusionXYSketch, fusionLauncher, launchFusionBrowser, newFusionPage, saveFusionDocument, savedFusionProject } from './FusionBrowserHarness.mjs';
const home = new URL(process.env.ASA_CAD_SHELL_URL ?? 'http://127.0.0.1:8215/').href;
const title = 'Fusion S02 rectangle';
const near = (a, e, t = .25) => assert.ok(Number.isFinite(a) && Math.abs(a - e) <= t);
let browser, page, errors;
try {
browser = await launchFusionBrowser();
({ page, errors } = await newFusionPage(browser));
await page.goto(home, { waitUntil: 'networkidle' });
const projectId = await createFusionPart(page, title), sketchId = await createFusionXYSketch(page);
const L = s => page.locator(s), K = k => page.keyboard.press(k), eq = (a, b) => assert.equal(a, b);
const snap = L('.live-sketch-palette [data-sketch-option="snap"]');
if (await snap.isChecked()) await snap.uncheck();
const R = '[data-testid="cad-sketch-interaction"][data-tool="rectangle"]', LA = '.live-sketch-palette button[aria-label="Вид на эскиз"]';
const ov = L('[data-testid="cad-sketch-overlay"]'), ly = L(R);
const pn = () => L('.live-parameters[data-command="sketch.rectangle"]');
const fd = k => pn().locator(`[data-rectangle-field="${k}"]`), set = (k, v) => fd(k).fill(String(v));
const at = (l, n) => l.getAttribute(n), ec = () => ov.getAttribute('data-entity-count');
const ph = () => L(`${R}[data-rectangle-phase="awaiting-opposite"]`).waitFor(), gh = () => L('[data-testid="sketch-rectangle-ghost-edge"]');
const act = async () => {
const b = L('.live-sketch-ribbon [data-native-command="ShapeRectangleTwoPoint"][data-command-id="sketch.rectangle"]');
await b.click(); await pn().waitFor(); await L('.live-workarea[data-active-command="sketch.rectangle"]').waitFor(); await ly.waitFor();
};
const done = async () => { await pn().waitFor({ state: 'detached' }); await L('.live-workarea[data-active-command=""]').waitFor(); };
const cnt = async n => { await L(`[data-testid="cad-sketch-overlay"][data-entity-count="${n}"]`).waitFor(); if (n) await page.waitForFunction(() => document.querySelector('[data-testid="sketch-solve-status"]')?.getAttribute('data-solve-status') === 'solved'); };
const scr = w => ly.evaluate((s, p) => { const m = (s.firstElementChild ?? s).getScreenCTM(), q = new DOMPoint(p[0], -p[1]).matrixTransform(m); return { x: q.x, y: q.y }; }, w);
const mv = async w => { const p = await scr(w); await page.mouse.move(p.x, p.y); await page.waitForTimeout(45); };
const clk = async w => { const p = await scr(w); await page.mouse.click(p.x, p.y); await page.waitForTimeout(80); };
const qk = id => L(`.live-quickbuttons [data-command-id="${id}"]`);
const undo = async n => { await qk('system.undo').click(); await cnt(n); };
const redo = async n => { await qk('system.redo').click(); await cnt(n); };
const sv = async () => (await saveFusionDocument(page, projectId)).document;
const st = async () => (await savedFusionProject(page, projectId)).document;
const S = d => JSON.stringify([d.sketches, d.constraints, d.dimensions, d.features]);
const is = async d => eq(S(await sv()), S(d));
const val = async (k, v) => near(Number(await fd(k).inputValue()), v);
const core = (d, n) => {
const s = d.sketches[0], es = s.entities, t = x => d.constraints.filter(c => c.type === x).length;
eq(d.sketches.length, 1); eq(s.id, sketchId); eq(s.support, 'XY'); eq(es.length, n * 4);
es.forEach((e, j) => eq(e.data.role, `rectangle-edge-${j % 4}`));
assert.deepEqual([t('horizontal'), t('vertical'), t('coincident'), d.constraints.length, d.dimensions.length, d.features.length], [n * 2, n * 2, n * 4, n * 8, 0, 0]);
};
const rc = (d, i, e) => {
const es = d.sketches[0].entities.slice(i * 4, i * 4 + 4), xs = es.flatMap(x => [x.data.from[0], x.data.to[0]]), ys = es.flatMap(x => [x.data.from[1], x.data.to[1]]);
near(Math.min(...xs), e.x); near(Math.min(...ys), e.y); near(Math.max(...xs) - Math.min(...xs), e.w); near(Math.max(...ys) - Math.min(...ys), e.h);
};
const waitCam = s => page.waitForFunction(x => (document.querySelector('.part-model-stage')?.dataset.camera ?? '').endsWith(x), s, { timeout: 20000 });

await act();
for (const [k, v] of [['width', ''], ['width', 'abc'], ['width', '0.0000001'], ['height', '0'], ['height', '-5']]) {
await set(k, v); eq(await at(fd(k), 'aria-invalid'), 'true');
await pn().locator('[role="alert"]').waitFor(); eq(await pn().locator('.live-commit').isEnabled(), false);
await fd(k).press('Enter');
eq(await ec(), '0'); eq(await pn().count(), 1);
eq(await at(fd(k), 'data-rectangle-draft'), 'false'); eq(await at(fd(k), 'readonly'), null);
await set(k, k === 'width' ? 60 : 40);
}
for (const m of ['Control', 'Alt', 'Meta']) await fd('width').press(m + '+Enter');
eq(await ec(), '0');
await fd('height').press('Enter'); await done(); await cnt(4);
const d1 = await sv(); core(d1, 1); rc(d1, 0, { x: -30, y: -20, w: 60, h: 40 });
await undo(0);
const u1 = await sv(); eq(u1.sketches[0].entities.length + u1.constraints.length + u1.dimensions.length, 0);
await redo(4); await is(d1);

await L(LA).click(); await page.waitForTimeout(180);
await act(); await clk([-20, -15]); await ph();
await mv([40, 25]); await gh().first().waitFor({ state: 'attached' }); eq(await gh().count(), 4);
await val('width', 60); await val('height', 40);
await clk([40, 25]); await done(); await cnt(8);
const d2 = await sv(); core(d2, 2); rc(d2, 1, { x: -20, y: -15, w: 60, h: 40 });
await undo(4); await is(d1);
await redo(8); await is(d2);

await act(); await clk([5, -5]); await ph(); await mv([35, 15]);
await val('width', 30); await val('height', 20);
await pn().locator('.live-commit').click(); await done(); await cnt(12);
const d3 = await sv(); core(d3, 3); rc(d3, 2, { x: 5, y: -5, w: 30, h: 20 });

const s3 = S(d3);
await act(); await clk([0, 0]); await ph(); await mv([15, 10]); await gh().first().waitFor({ state: 'attached' });
await K('Escape'); await done();
eq(S(await st()), s3);
await act(); await clk([0, 0]); await ph(); await mv([15, 10]);
await pn().getByRole('button', { name: 'Отмена', exact: true }).click(); await done();
eq(await ec(), '12'); eq(S(await st()), s3);

await act(); eq(await fd('width').inputValue(), '30'); eq(await fd('height').inputValue(), '20');
await set('width', 50); await set('height', 30);
await pn().locator('.live-commit').click(); await done(); await cnt(16);
const d4 = await sv(); core(d4, 4); rc(d4, 3, { x: -25, y: -15, w: 50, h: 30 });
await undo(12); await is(d3);
await redo(16); await is(d4);

await act(); await L('.part-model-stage').focus(); await K('Enter');
await done(); await cnt(20);
const d5 = await sv(); core(d5, 5); rc(d5, 4, { x: -25, y: -15, w: 50, h: 30 });
await undo(16); await is(d4);
await redo(20);

await act(); await L('.cad-app').focus(); await K('Control+Enter');
await done(); await cnt(24);
core(await sv(), 6);
await undo(20); await is(d5);

await act(); await L('.live-scene').click({ button: 'right' });
await L('.live-context .marking-list button').first().click(); await done(); await cnt(24);
core(await sv(), 6);
await undo(20); await is(d5);
const stable = await sv();

await page.getByRole('button', { name: 'ASA CAD — на главную', exact: true }).click();
await fusionLauncher(page).waitFor();
await fusionLauncher(page).getByRole('button', { name: `Продолжить: ${title}`, exact: true }).click();
await L(`[data-timeline-sketch="${sketchId}"]`).click(); await cnt(20);
eq(S(await st()), S(stable));

await act(); await L('.cube-adjacent-up').click(); await waitCam(':gated');
await fd('height').press('Enter'); await page.waitForTimeout(150);
eq(await pn().count(), 1); eq(await ec(), '20');
eq(await at(fd('width'), 'data-rectangle-draft'), 'false'); eq(await at(fd('width'), 'readonly'), null);
assert.match(await L('.live-status').textContent(), /Камера не готова/);
await L(LA).click(); await waitCam(':aligned');
await fd('height').press('Enter'); await done(); await cnt(24);
core(await sv(), 6);
await undo(20); await is(stable);
assertNoPageErrors(errors, 'rect');
console.log('Fusion rectangle PASS');
} finally {
await browser?.close();
}
