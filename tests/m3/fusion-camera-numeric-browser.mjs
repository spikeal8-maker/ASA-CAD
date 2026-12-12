import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import {
  assertNoPageErrors, createFusionPart, createFusionXYSketch, launchFusionBrowser,
  newFusionPage, saveFusionDocument,
} from './FusionBrowserHarness.mjs';

// A06A: numeric anchors + CSS snap in stage-local CSS px vs actual camera affine.
const home = process.env.ASA_CAD_SHELL_URL ?? 'http://127.0.0.1:18190/';
const out = process.env.ASA_FUSION_A06A_DIR ?? 'test-results/fus-a06a';
const STAGE = '[data-testid="part-model-stage"]';
const LEN = '[data-testid="fusion-line-length-input"]';
const ANG = '[data-testid="fusion-line-angle-input"]';
const SNAPM = '[data-testid="fusion-line-snap"]';
const r = { task: 'FUS/A06A', status: 'RUNNING', cases: [] };
let browser, page, projectId, errors = [];
const cam = pg => pg.locator(STAGE).getAttribute('data-camera');
const waitCam = (pg, s) => pg.waitForFunction(([st, x]) => (document.querySelector(st)?.dataset.camera ?? '').endsWith(x), [STAGE, s], { timeout: 30_000 });
const snapS = pg => pg.evaluate(() => JSON.parse(document.querySelector('canvas[data-camera-snapshot]').dataset.cameraSnapshot ?? 'null'));
const mul = (m, v) => [0, 1, 2, 3].map(i => m[i] * v[0] + m[4 + i] * v[1] + m[8 + i] * v[2] + m[12 + i] * v[3]);
const pt = async (pg, [x, y]) => { const s = await snapS(pg); const p = mul(s.projectionMatrix, mul(s.viewMatrix, [x, y, 0, 1])); return [s.rect.left + (p[0] / p[3] + 1) * s.rect.width / 2, s.rect.top + (1 - p[1] / p[3]) * s.rect.height / 2]; };
const ent = pg => pg.locator('[data-testid="cad-sketch-overlay"]').getAttribute('data-entity-count').then(Number);
const near = (a, b, m, t = 1e-9) => assert.ok(Number.isFinite(a) && Math.abs(a - b) <= t, `${m} ${a}!=${b}`);
const doc = async pg => (await saveFusionDocument(pg, projectId)).document;
const lines = d => d.sketches.find(s => s.support === 'XY').entities.filter(e => e.type === 'line');
const step = async (name, run) => { const it = { name, status: 'RUNNING' }; r.cases.push(it); try { await run(); assertNoPageErrors(errors, name); it.status = 'PASS'; } catch (e) { it.status = 'FAIL'; it.error = String(e.message); throw e; } };
const L = pg => pg.locator('[data-testid="fusion-line-dynamic-input"]');
const start = async (pg, at) => { await pg.locator('.live-sketch-ribbon [data-command-id="sketch.line"]').click(); await pg.locator(STAGE + '[data-line-solver-ready="true"]').waitFor(); await pg.mouse.click(...at); await L(pg).waitFor(); };
const preview = async (pg, xy) => { await pg.mouse.move(...(await pt(pg, xy))); await pg.locator(LEN).waitFor(); };
const commit = async (pg, l, a) => { const len = pg.locator(LEN); await len.click(); await len.fill(String(l)); await len.press('Tab'); await pg.locator(ANG).fill(String(a)); await pg.locator(ANG).press('Enter'); await L(pg).waitFor({ state: 'detached' }); };
const reenter = async pg => { await pg.locator('[data-palette-command="sketch.finish"]').click(); await pg.locator('.live-workarea[data-workspace="solid"]').waitFor(); await pg.locator('.live-timeline button[data-timeline-sketch]').last().click(); await waitCam(pg, ':aligned'); };
const gated = pg => pg.locator('[data-testid="cad-sketch-interaction"]').getAttribute('data-presentation-gated');
const anchorCommit = async (n) => {
  await start(page, await pt(page, [0, 0]));
  await preview(page, [40, 0]);
  const len = page.locator(LEN);
  assert.match(await len.inputValue(), /^[0-9.,]+$/, 'readable');
  assert.equal(await gated(page), 'false', 'ungated');
  await len.click();
  await commit(page, 30, 0);
  assert.equal(await ent(page), n);
  const en = lines(await doc(page)).at(-1);
  near(en.data.from[0], 0, 'fx'); near(en.data.to[0], 30, 'tx');
};
// near = 6 CSS px from endpoint [30,0] (snaps, tol 9px); far = 15 CSS px (must not snap, marker absent)
const snapTest = async (base) => {
  const p = await pt(page, [30, 0]);
  await start(page, [p[0], p[1] + 6]);
  await preview(page, [60, 0]);
  assert.ok(await page.locator(SNAPM).count() >= 1, 'snap near');
  await commit(page, 30, 0);
  assert.equal(await ent(page), base + 1);
  const en = lines(await doc(page)).at(-1);
  near(en.data.from[0], 30, 'fx'); near(en.data.from[1], 0, 'fy'); near(en.data.to[0], 60, 'tx');
  const q = await pt(page, [30, 0]);
  await start(page, [q[0], q[1] + 15]);
  await preview(page, [80, 20]);
  assert.equal(await page.locator(SNAPM).count(), 0, 'far no snap');
  await page.locator('.cad-app').focus();
  await page.keyboard.press('Escape');
};
try {
  await mkdir(out, { recursive: true });
  browser = await launchFusionBrowser();
  ({ page, errors } = await newFusionPage(browser));
  await page.goto(home);
  projectId = await createFusionPart(page, 'A06A');
  await createFusionXYSketch(page);
  await waitCam(page, ':aligned');
  await step('Aligned: anchors readable, commit exact', async () => {
    await anchorCommit(1);
  });
  await step('Tilt: anchors live, commit exact', async () => {
    await page.locator('[data-cube-direction="1,1,1"]').click();
    await waitCam(page, ':gated');
    await anchorCommit(2);
  });
  await step('Edge-on: gated, draft kept, fail-closed', async () => {
    await reenter(page);
    await start(page, await pt(page, [0, 0]));
    await preview(page, [40, 0]);
    const ph0 = await L(page).getAttribute('data-line-phase');
    await page.locator('.cube-adjacent-up').click();
    await waitCam(page, ':gated');
    assert.equal(await gated(page), 'true', 'interaction gated');
    assert.equal(await L(page).count(), 1, 'draft kept');
    assert.equal(await L(page).getAttribute('data-line-phase'), ph0, 'phase kept');
    assert.equal(await page.locator(LEN).count(), 0, 'inputs fail-closed');
    await page.locator('.cad-app').focus();
    await page.keyboard.press('Escape');
    await L(page).waitFor({ state: 'detached' });
    assert.equal(await ent(page), 2, 'cancel clean');
  });
  await step('Snap near/far, zoom+tilt scales', async () => {
    await reenter(page);
    const rev = m => Number((m.match(/:(\d+):/) ?? [0, 0])[1]);
    const m0 = rev(await cam(page));
    await page.locator('.live-navigation button[aria-label="Приблизить"]').click();
    await waitCam(page, ':gated');
    assert.ok(rev(await cam(page)) > m0, 'zoom cam');
    await snapTest(2);
    await reenter(page);
    await page.locator('[data-cube-direction="1,1,1"]').click();
    await waitCam(page, ':gated');
    await snapTest(3);
  });
  await step('DPR2 960x540: clamped anchor, commit + 6px CSS snap exact', async () => {
    const ctx = await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 });
    const pg = await ctx.newPage();
    pg.on('pageerror', e => errors.push(e.message));
    await pg.goto(home);
    const pid2 = await createFusionPart(pg, 'DPR');
    await createFusionXYSketch(pg);
    await waitCam(pg, ':aligned');
    await start(pg, await pt(pg, [0, 0]));
    await preview(pg, [40, 0]);
    const sb = await pg.locator(STAGE).boundingBox(), bb = await pg.locator(LEN).boundingBox();
    assert.ok(bb.x >= sb.x && bb.x + bb.width <= sb.x + sb.width && bb.y >= sb.y && bb.y + bb.height <= sb.y + sb.height, 'clamped');
    await commit(pg, 30, 0);
    const e = await pt(pg, [30, 0]);
    await start(pg, [e[0], e[1] + 6]);
    await preview(pg, [60, 0]);
    assert.ok(await pg.locator(SNAPM).count() >= 1, 'snap dpr2');
    await commit(pg, 30, 0);
    assert.equal(await ent(pg), 2);
    const d2 = await saveFusionDocument(pg, pid2);
    const en = d2.document.sketches.find(s => s.support === 'XY').entities.filter(x => x.type === 'line').at(-1);
    near(en.data.from[0], 30, 'dpr fx'); near(en.data.from[1], 0, 'dpr fy');
    await ctx.close();
  });
  r.status = 'PASS';
} catch (e) {
  r.status = 'FAIL'; r.error = String(e);
  if (page) try { await page.screenshot({ path: out + '/fail.png' }); } catch { }
  throw e;
} finally {
  r.pageErrors = errors;
  try { await browser?.close(); } catch { }
  await writeFile(out + '/report.json', JSON.stringify(r, null, 2) + '\n');
}
console.log('A06A browser done');
