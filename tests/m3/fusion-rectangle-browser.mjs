import assert from 'node:assert/strict';
import { assertNoPageErrors, atFusionEditor, createFusionPart, createFusionXYSketch, fusionLauncher,
  launchFusionBrowser, newFusionPage, saveFusionDocument, savedFusionProject } from './FusionBrowserHarness.mjs';
const home = new URL(process.env.ASA_CAD_SHELL_URL ?? 'http://127.0.0.1:8215/').href;
const title = 'Fusion S02 rectangle';
const near = (a, e, t = 0.25) => assert.ok(Number.isFinite(a) && Math.abs(a - e) <= t, `expected ${e}, got ${a}`);
let browser, page, errors;
try {
  browser = await launchFusionBrowser();
  ({ page, errors } = await newFusionPage(browser));
  await page.goto(home, { waitUntil: 'networkidle' });
  const projectId = await createFusionPart(page, title), sketchId = await createFusionXYSketch(page);
  const snap = page.locator('.live-sketch-palette [data-sketch-option="snap"]');
  if (await snap.isChecked()) await snap.uncheck();
  const R = '[data-testid="cad-sketch-interaction"][data-tool="rectangle"]';
  const ov = page.locator('[data-testid="cad-sketch-overlay"]'), ly = page.locator(R);
  const pn = () => page.locator('.live-parameters[data-command="sketch.rectangle"]');
  const fd = k => pn().locator(`[data-rectangle-field="${k}"]`), set = (k, v) => fd(k).fill(String(v));
  const ec = () => ov.getAttribute('data-entity-count');
  const ph = () => page.locator(`${R}[data-rectangle-phase="awaiting-opposite"]`).waitFor();
  const gh = () => page.locator('[data-testid="sketch-rectangle-ghost-edge"]');
  const act = async () => {
    const b = page.locator('.live-sketch-ribbon [data-native-command="ShapeRectangleTwoPoint"][data-command-id="sketch.rectangle"]');
    assert.equal(await b.isEnabled(), true);
    await b.click(); await pn().waitFor(); await page.locator('.live-workarea[data-active-command="sketch.rectangle"]').waitFor(); await ly.waitFor();
  };
  const done = async () => { await pn().waitFor({ state: 'detached' }); await page.locator('.live-workarea[data-active-command=""]').waitFor(); };
  const cnt = async n => {
    await page.locator(`[data-testid="cad-sketch-overlay"][data-entity-count="${n}"]`).waitFor();
    if (n) await page.waitForFunction(() => document.querySelector('[data-testid="sketch-solve-status"]')?.getAttribute('data-solve-status') === 'solved');
  };
  const scr = w => ly.evaluate((s, p) => {
    const m = (s.firstElementChild ?? s).getScreenCTM();
    if (!m) throw new Error('no CTM');
    const q = new DOMPoint(p[0], -p[1]).matrixTransform(m);
    return { x: q.x, y: q.y };
  }, w);
  const mv = async w => { const p = await scr(w); await page.mouse.move(p.x, p.y); await page.waitForTimeout(45); };
  const clk = async w => { const p = await scr(w); await page.mouse.click(p.x, p.y); await page.waitForTimeout(80); };
  const qk = id => page.locator(`.live-quickbuttons [data-command-id="${id}"]`);
  const sv = async () => (await saveFusionDocument(page, projectId)).document;
  const st = async () => (await savedFusionProject(page, projectId)).document;
  const state = d => JSON.stringify([d.sketches, d.constraints, d.dimensions, d.features]);
  const core = (d, n) => {
    const s = d.sketches[0], es = s.entities, t = x => d.constraints.filter(c => c.type === x).length;
    assert.equal(d.sketches.length, 1); assert.equal(s.id, sketchId); assert.equal(s.support, 'XY'); assert.equal(es.length, n * 4);
    es.forEach((e, j) => { assert.equal(e.type, 'line'); assert.equal(e.data.role, `rectangle-edge-${j % 4}`); });
    assert.deepEqual([t('horizontal'), t('vertical'), t('coincident'), d.constraints.length, d.dimensions.length, d.features.length],
      [n * 2, n * 2, n * 4, n * 8, 0, 0], 'core rectangle semantics');
  };
  const rc = (d, i, e) => {
    const es = d.sketches[0].entities.slice(i * 4, i * 4 + 4);
    const xs = es.flatMap(x => [x.data.from[0], x.data.to[0]]), ys = es.flatMap(x => [x.data.from[1], x.data.to[1]]);
    near(Math.min(...xs), e.x); near(Math.min(...ys), e.y); near(Math.max(...xs) - Math.min(...xs), e.w); near(Math.max(...ys) - Math.min(...ys), e.h);
  };

  await act();
  assert.equal(await fd('width').inputValue(), '60'); assert.equal(await fd('height').inputValue(), '40');
  for (const [k, v] of [['width', ''], ['width', 'abc'], ['height', '-5']]) {
    await set(k, v); assert.equal(await fd(k).getAttribute('aria-invalid'), 'true');
    await pn().locator('[role="alert"]').waitFor(); assert.equal(await pn().locator('.live-commit').isEnabled(), false);
    await fd(k).press('Enter'); assert.equal(await ec(), '0'); assert.equal(await pn().count(), 1);
    await set(k, k === 'width' ? 60 : 40);
  }
  await fd('height').press('Enter'); await done(); await cnt(4);
  const doc1 = await sv(); core(doc1, 1); rc(doc1, 0, { x: -30, y: -20, w: 60, h: 40 });
  await qk('system.undo').click(); await cnt(0);
  const u1 = await sv(); assert.equal(u1.sketches[0].entities.length, 0); assert.equal(u1.constraints.length + u1.dimensions.length, 0);
  await qk('system.redo').click(); await cnt(4); assert.equal(state(await sv()), state(doc1));

  await page.locator('.live-sketch-palette button[aria-label="Вид на эскиз"]').click(); await page.waitForTimeout(180);
  await act(); await clk([-20, -15]); await ph();
  assert.equal(await ec(), '4'); assert.equal(await fd('width').getAttribute('readonly'), '');
  await mv([40, 25]); await gh().first().waitFor({ state: 'attached' }); assert.equal(await gh().count(), 4);
  near(Number(await fd('width').inputValue()), 60); near(Number(await fd('height').inputValue()), 40);
  await clk([40, 25]); await done(); await cnt(8);
  const doc2 = await sv(); core(doc2, 2); rc(doc2, 1, { x: -20, y: -15, w: 60, h: 40 });
  await qk('system.undo').click(); await cnt(4); assert.equal(state(await sv()), state(doc1));
  await qk('system.redo').click(); await cnt(8); assert.equal(state(await sv()), state(doc2));

  await act(); await clk([5, -5]); await ph(); await mv([35, 15]);
  near(Number(await fd('width').inputValue()), 30); near(Number(await fd('height').inputValue()), 20);
  await pn().locator('.live-commit').click(); await done(); await cnt(12);
  const doc3 = await sv(); core(doc3, 3); rc(doc3, 2, { x: 5, y: -5, w: 30, h: 20 });

  const stable3 = state(doc3);
  await act(); await clk([0, 0]); await ph(); await mv([15, 10]); await gh().first().waitFor({ state: 'attached' }); assert.equal(await gh().count(), 4);
  await page.keyboard.press('Escape'); await done();
  assert.equal(await ec(), '12'); assert.equal(state(await st()), stable3);
  await act(); await clk([0, 0]); await ph(); await mv([15, 10]);
  await pn().getByRole('button', { name: 'Отмена', exact: true }).click(); await done();
  assert.equal(await ec(), '12'); assert.equal(state(await st()), stable3);

  await act(); assert.equal(await fd('width').inputValue(), '30'); assert.equal(await fd('height').inputValue(), '20');
  await set('width', 50); await set('height', 30);
  await pn().locator('.live-commit').click(); await done(); await cnt(16);
  const doc4 = await sv(); core(doc4, 4); rc(doc4, 3, { x: -25, y: -15, w: 50, h: 30 });
  await qk('system.undo').click(); await cnt(12); assert.equal(state(await sv()), state(doc3));
  await qk('system.redo').click(); await cnt(16);
  const stable = await sv(); assert.equal(state(stable), state(doc4));

  await page.getByRole('button', { name: 'ASA CAD — на главную', exact: true }).click();
  await fusionLauncher(page).waitFor();
  await fusionLauncher(page).getByRole('button', { name: `Продолжить: ${title}`, exact: true }).click();
  await atFusionEditor(page, projectId, 1);
  await page.locator(`[data-timeline-sketch="${sketchId}"]`).click(); await cnt(16);
  assert.equal(state(await st()), state(stable));
  const look = page.locator('.live-sketch-palette button[aria-label="Вид на эскиз"]');
  if (await look.isEnabled()) await look.click();
  assert.equal(await ov.locator('line[data-sketch-entity-id]').count(), 16);
  assertNoPageErrors(errors, 'Fusion rectangle');
  console.log('ASA-CAD Fusion rectangle PASS');
} finally {
  await browser?.close();
}
