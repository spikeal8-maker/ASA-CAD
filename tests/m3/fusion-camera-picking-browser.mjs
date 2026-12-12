import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import {
  activateFusionCircle, assertNoPageErrors, cancelFusionCircle, createFusionPart,
  createFusionXYSketch, launchFusionBrowser, newFusionPage, saveFusionDocument,
} from './FusionBrowserHarness.mjs';

const home = new URL(process.env.ASA_CAD_SHELL_URL ?? 'http://127.0.0.1:18190/').href;
const out = process.env.ASA_FUSION_PICKING_DIR ?? 'test-results/fus-a06';
const STAGE = '[data-testid="part-model-stage"]';
const CIRC = '.live-parameters[data-command="sketch.circle"]';
const r = { task: 'FUS/A06', status: 'RUNNING', url: home, cases: [] };
let browser, page, failure, projectId, errors = [], entityId;
const cam = () => page.locator(STAGE).getAttribute('data-camera');
const waitCam = s => page.waitForFunction(([st, x]) => (document.querySelector(st)?.dataset.camera ?? '').endsWith(x), [STAGE, s], { timeout: 30_000 });
const rev = m => Number((m.match(/^ready:(\d+):/) ?? [0, 0])[1]);
const ent = () => page.locator('[data-testid="cad-sketch-overlay"]').getAttribute('data-entity-count').then(Number);
const snap = () => page.evaluate(() => JSON.parse(document.querySelector('[data-testid="cad-viewport"] canvas').dataset.cameraSnapshot ?? 'null'));
const mul = (m, v) => [0, 1, 2, 3].map(i => m[i] * v[0] + m[4 + i] * v[1] + m[8 + i] * v[2] + m[12 + i] * v[3]);
const pt = async ([x, y]) => {
  const s = await snap();
  const p = mul(s.projectionMatrix, mul(s.viewMatrix, [x, y, 0, 1]));
  return [s.rect.left + (p[0] / p[3] + 1) * s.rect.width / 2, s.rect.top + (1 - p[1] / p[3]) * s.rect.height / 2];
};
const near = (a, b, m, t = 0.15) => assert.ok(Number.isFinite(a) && Math.abs(a - b) <= t, `${m}: ${a} != ${b}`);
const doc = async () => (await saveFusionDocument(page, projectId)).document;
const circ = d => d.sketches.find(s => s.support === 'XY').entities.find(e => e.type === 'circle');
const dia = () => page.locator(CIRC).getByLabel(/Диаметр/);
const step = async (name, run) => {
  const it = { name, status: 'RUNNING' }; r.cases.push(it);
  try { await run(); assertNoPageErrors(errors, name); it.status = 'PASS'; }
  catch (e) { it.status = 'FAIL'; it.error = String(e.message); throw e; }
};
try {
  await mkdir(out, { recursive: true });
  browser = await launchFusionBrowser();
  ({ page, errors } = await newFusionPage(browser));
  await page.goto(home);
  projectId = await createFusionPart(page, 'A06');
  await createFusionXYSketch(page);
  await waitCam(':aligned');
  await step('Tilt+zoom: real cube and toolbar change actual camera', async () => {
    const s0 = await snap(), m0 = rev(await cam());
    await page.locator('[data-cube-direction="1,1,1"]').click();
    const s1 = await snap(), m1 = rev(await cam());
    assert.match(await cam(), /^ready:\d+:gated$/);
    assert.ok(m1 > m0, 'tilt revision');
    assert.notDeepEqual(s1.viewMatrix, s0.viewMatrix, 'tilt matrix');
    await page.locator('.live-navigation button[aria-label="Приблизить"]').click();
    const s2 = await snap(), m2 = rev(await cam());
    assert.ok(m2 > m1, 'zoom revision');
    assert.notDeepEqual(s2.viewMatrix, s1.viewMatrix, 'zoom matrix');
  });
  await step('Tilted+zoomed: Circle40 at (20,10) exact', async () => {
    await activateFusionCircle(page);
    await page.mouse.click(...(await pt([20, 10])));
    await dia().fill('40');
    await page.keyboard.press('Enter');
    await page.locator(CIRC).waitFor({ state: 'detached' });
    assert.equal(await ent(), 1);
    const en = circ(await doc());
    near(en.data.center[0], 20, 'cx'); near(en.data.center[1], 10, 'cy'); near(en.data.diameter, 40, 'd', 0.01);
    entityId = en.id;
  });
  await step('Select exact stable entity ID on projected geometry', async () => {
    await page.mouse.click(...(await pt([0, 10])));
    await page.locator(`.cad-app[data-selected-sketch-entity-id="${entityId}"]`).waitFor();
    await page.locator(`[data-sketch-entity-id="${entityId}"].selected`).waitFor({ state: 'attached' });
  });
  await step('Drag known local delta (5,2); saved exact center', async () => {
    const p0 = await pt([0, 10]), p1 = await pt([5, 12]);
    await page.mouse.move(...p0); await page.mouse.down();
    await page.mouse.move((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2); await page.mouse.move(...p1);
    await page.mouse.up();
    const en = circ(await doc());
    assert.equal(en.id, entityId, 'same stable ID after drag');
    near(en.data.center[0], 25, 'dx'); near(en.data.center[1], 12, 'dy'); near(en.data.diameter, 40, 'd', 0.01);
  });
  await step('Undo/Redo one edit', async () => {
    await page.locator('.live-quickbuttons [data-command-id="system.undo"]').click();
    await page.waitForTimeout(400);
    let en = circ(await doc());
    near(en.data.center[0], 20, 'undo cx'); near(en.data.center[1], 10, 'undo cy');
    await page.locator('.live-quickbuttons [data-command-id="system.redo"]').click();
    await page.waitForTimeout(400);
    en = circ(await doc());
    near(en.data.center[0], 25, 'redo cx'); near(en.data.center[1], 12, 'redo cy');
  });
  await step('Save/reopen: same geometry and ID', async () => {
    const en = circ(await doc());
    await page.goto(home);
    await page.locator('.asa-launcher-project').first().click();
    await page.locator('.cad-app[data-sketch-count="1"]').waitFor();
    const en2 = circ(await doc());
    assert.equal(en2.id, en.id, 'stable ID survives reopen');
    near(en2.data.center[0], 25, 'reopen cx'); near(en2.data.center[1], 12, 'reopen cy'); near(en2.data.diameter, 40, 'reopen d', 0.01);
    await page.locator('.live-timeline button[data-timeline-sketch]').last().click();
    await page.locator(`${STAGE}[data-sketch-support="XY"]`).waitFor();
    await waitCam(':aligned');
  });
  await step('Edge-on: input rejected, draft kept, no mutation', async () => {
    const before = JSON.stringify(await doc()), baseEnt = await ent();
    await activateFusionCircle(page);
    const panel = page.locator(CIRC);
    await dia().fill('40');
    await page.locator('.cube-adjacent-up').click();
    await waitCam(':gated');
    assert.equal(await page.locator('[data-testid="cad-sketch-interaction"]').getAttribute('data-presentation-gated'), 'true');
    assert.equal(await page.locator('[data-testid="cad-sketch-selection-layer"]').getAttribute('data-presentation-gated'), 'true');
    await page.mouse.click(...(await pt([25, 25])));
    await dia().press('Enter');
    await page.waitForTimeout(300);
    assert.match(await page.locator('.live-status').textContent(), /Камера не готова/);
    assert.equal(await ent(), baseEnt, 'edge-on must not commit');
    assert.ok(await panel.count(), 'draft kept');
    assert.equal(JSON.stringify(await doc()), before, 'no document mutation');
    await cancelFusionCircle(page);
    assert.equal(await ent(), baseEnt);
  });
  await step('Recover normal; release outside canvas -> no false commit', async () => {
    await page.locator('.cube-home').click();
    await waitCam(':aligned');
    const before = JSON.stringify(await doc()), baseEnt = await ent();
    await activateFusionCircle(page);
    await dia().fill('40');
    const p = await pt([10, 5]);
    await page.mouse.move(...p); await page.mouse.down();
    await page.mouse.move(p[0] + 700, p[1] + 120);
    await page.mouse.up();
    await page.waitForTimeout(300);
    assert.equal(await ent(), baseEnt, 'release outside must not commit');
    await cancelFusionCircle(page);
    assert.equal(await ent(), baseEnt);
    assert.equal(JSON.stringify(await doc()), before, 'no document mutation');
  });
  r.status = 'PASS';
} catch (e) {
  failure = e; r.status = 'FAIL'; r.error = String(e);
  if (page) try { await page.screenshot({ path: out + '/f.png' }); } catch { }
} finally {
  r.pageErrors = errors;
  try { await browser?.close(); } catch { }
  await writeFile(out + '/report.json', JSON.stringify(r) + '\n');
}
if (failure) throw failure;
console.log('A06 picking PASS');
