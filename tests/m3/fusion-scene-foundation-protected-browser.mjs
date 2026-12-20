import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { assertNoPageErrors, atFusionEditor, createFusionPart, launchFusionBrowser, newFusionPage, saveFusionDocument } from './FusionBrowserHarness.mjs';
import { addCircle, cam, camReady, finish, makeSketch, near, ok, project } from './fusion-scene-foundation-support.mjs';

// FUS/SCENE01 v2 protected companion, real UI only.
const home = process.env.ASA_CAD_SHELL_URL ?? 'http://127.0.0.1:8090/';
const out = process.env.ASA_FUSION_SCENE_EVIDENCE_DIR ?? 'test-results/fusion-scene-foundation-protected';
const STG = '[data-testid="part-model-stage"]';
const r = { task: 'FUS/SCENE01-PROT', status: 'RUNNING', url: home, cases: [], shots: [] };
let browser, page, errors, projectId, st0, failure, it;
const S = () => page.locator(STG);
const C = () => page.locator('[data-testid="live-viewcube"]');
const T = '.live-cube-tile[data-cube-direction="1,0,0"]';
const shot = n => page.screenshot({ path: out + '/' + n }).then(() => r.shots.push(n));
const cbx = () => page.locator('[data-testid="cad-viewport"] canvas').boundingBox();
async function step(n, fn) {
  r.cases.push(it = { n, status: 'RUNNING' });
  try { await fn(); assertNoPageErrors(errors, n); it.status = 'PASS'; }
  catch (e) { it.status = 'FAIL'; it.error = String(e); throw e; }
}
const until = async (p, l) => { const t = Date.now() + 15_000; for (;;) { if (await p()) return; if (Date.now() > t) throw new Error(l); await page.waitForTimeout(100); } };
const js = x => JSON.stringify(x);
const drag = async (x, y, dx, dy, o = {}) => { await page.mouse.move(x, y); await page.mouse.down(o); await page.mouse.move(x + dx, y + dy, { steps: 8 }); await page.mouse.up(o); };
try {
  await mkdir(out, { recursive: true });
  r.gitHead = execFileSync('git', ['rev-parse', 'HEAD']).toString().trim();
  browser = await launchFusionBrowser();
  ({ page, errors } = await newFusionPage(browser));
  await page.goto(home, { waitUntil: 'networkidle' });
  projectId = await createFusionPart(page, 'SCENE01P');

  await step('YZ circle D40 (20,10)', async () => {
    st0 = await makeSketch(page, 'YZ');
    await addCircle(page);
    await shot('01-yz.png');
  });

  await step('Finish: read-only + pose continuity', async () => {
    const saved = await saveFusionDocument(page, projectId);
    const yz = saved.document.sketches.find(s => s.support === 'YZ');
    const c = yz.entities[0].data;
    assert.equal(yz.entities[0].type, 'circle');
    near(c.center[0], 20, .15, 'cx'); near(c.center[1], 10, .15, 'cy'); near(c.diameter, 40, .001, 'd');
    await finish(page);
    assert.equal(await S().getAttribute('data-sketch-context'), 'read-only');
    assert.equal(await S().getAttribute('data-sketch-id'), yz.id, 'sketch id');
    const st1 = await camReady(page);
    assert.ok(ok(st1));
    for (const k of ['position', 'target', 'up']) for (let i = 0; i < 3; i++) near(st1[k][i], st0[k][i], .001, k + i);
    await shot('02.png');
  });

  await step('Center + perimeter @30deg', async () => {
    const st = await camReady(page);
    const a = Math.PI / 6, [ec, ep] = project(st, [[20, 10], [20 + 20 * Math.cos(a), 10 + 20 * Math.sin(a)]]);
    const g = await page.evaluate(t => {
      const el = document.querySelector('.cad-sketch-overlay-entity.circle');
      const cx = +el.getAttribute('cx'), cy = +el.getAttribute('cy'), r0 = +el.getAttribute('r');
      const m = el.getScreenCTM(), f = (x, y) => { const p = new DOMPoint(x, y).matrixTransform(m); return [p.x, p.y] };
      return { cx, cy, r0, c: f(cx, cy), p: f(cx + r0 * Math.cos(t), cy - r0 * Math.sin(t)) };
    }, a);
    near(g.cx, 20, .01, 'cx'); near(g.cy, -10, .01, 'cy'); near(g.r0, 20, .01, 'r');
    near(Math.hypot(g.c[0] - ec[0], g.c[1] - ec[1]), 0, 1, 'center');
    near(Math.hypot(g.p[0] - ep[0], g.p[1] - ep[1]), 0, 1, 'perim30');
    await shot('03-perim.png');
  });

  await step('Perspective suppress + restore', async () => {
    const OVL = '[data-testid="cad-sketch-overlay"]';
    const pick = re => page.locator('.cube-menu [role="menuitem"]').filter({ hasText: re }).click();
    await C().locator('.cube-menu-button').click(); await pick(/^Перспектива$/);
    await page.locator(`${STG}[data-camera^="not-ready:"]`).waitFor();
    assert.match(await S().getAttribute('data-camera'), /unsupported-projection/);
    await page.locator(OVL).waitFor({ state: 'hidden', timeout: 10_000 });
    assert.equal(await C().getAttribute('data-projection'), 'perspective');
    const st = await cam(page);
    assert.ok(st.canvas && st.vis === 'visible');
    await shot('04.png');
    await C().locator('.cube-menu-button').click(); await pick(/^Ортографическая$/);
    await page.locator(`${STG}[data-camera^="ready:"]`).waitFor();
    await page.locator(OVL).waitFor();
    assert.equal(await C().getAttribute('data-projection'), 'orthographic');
  });

  await step('Plane select: YZ only', async () => {
    await page.locator(T).click();
    await page.locator(`${STG}[data-camera^="ready:"]`).waitFor({ timeout: 15000 });
    const box = await cbx();
    // Pick the plane outside the closed profile. Its interior now selects the sketch.
    await page.mouse.click(box.x + box.width / 2 - 46, box.y + box.height / 2 - 32);
    await page.locator(`${STG}[data-selected-base-plane="YZ"]`).waitFor();
    await shot('05-plane.png');
  });

  await step('Nav invariance: cube/MMB/Shift+MMB', async () => {
    const b = await saveFusionDocument(page, projectId);
    const sid = await S().getAttribute('data-sketch-id');
    const tl = () => page.locator('.live-timeline button[data-timeline-sketch]').count();
    const t0 = await tl();
    const a = await cam(page);
    const bb = await page.locator(T).boundingBox();
    await drag(bb.x + bb.width / 2, bb.y + bb.height / 2, 26, -14);
    await until(async () => js((await cam(page)).position) !== js(a.position), 'cube orbit');
    const box = await cbx();
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    const c = await cam(page);
    await drag(cx, cy, -84, 42, { button: 'middle' });
    await until(async () => js((await cam(page)).target) !== js(c.target), 'MMB pan');
    const e = await cam(page);
    await page.keyboard.down('Shift');
    await drag(cx, cy, 70, -35, { button: 'middle' });
    await page.keyboard.up('Shift');
    await until(async () => js((await cam(page)).position) !== js(e.position), 'Shift+MMB rotate');
    const f = await saveFusionDocument(page, projectId);
    assert.equal(f.document.documentId, b.document.documentId, 'doc id');
    assert.equal(js(f.document.sketches), js(b.document.sketches), 'sketches');
    assert.equal(f.document.features.length, b.document.features.length, 'features');
    assert.equal(f.document.bodies.length, b.document.bodies.length, 'bodies');
    assert.equal(await S().getAttribute('data-sketch-id'), sid, 'sketch id');
    assert.equal(await tl(), t0, 'timeline');
    await shot('06-nav.png');
  });

  await step('KOMPAS protected chrome + HUD', async () => {
    for (const s of ['.live-top', '.live-quickbuttons', '.live-navigation', '.asa-editor-root'])
      await page.locator(s).first().waitFor({ state: 'attached' });
    assert.equal(await page.locator('.asa-editor-root[data-mode="fusion"]').count(), 1, 'fusion root');
    assert.equal(await page.locator('.live-quickbuttons [data-command-id="system.save"]').count(), 1, 'save');
    const hud = page.locator('[data-testid="sketch-readonly-hud"]');
    assert.equal(await hud.count(), 1, 'hud');
    assert.ok((await hud.innerText()).includes('Только просмотр'), 'hud text');
    assert.ok((await S().getAttribute('class')).includes('fusion-readonly-sketch'), 'stage class');
    await shot('07-kompas.png');
  });

  // FUS/SCENE01 v2.2: a second named project in the same SPA must not inherit
  // the first project's camera pose; it opens on its own fresh home pose.
  await step('Project isolation: B fresh home camera', async () => {
    const box = await cbx();
    await page.locator('.live-navigation [aria-label="Панорамирование"]').click();
    await drag(box.x + box.width / 2, box.y + box.height / 2, 64, 40);
    await until(async () => { const s = await cam(page); return s.target && s.target.some(v => Math.abs(v) > 0.001); }, 'pan A');
    const aFinal = await cam(page);
    await page.locator('[aria-label="ASA CAD — на главную"]').click();
    await page.locator('[data-testid="three-mode-launcher"]').waitFor();
    const projectIdB = await createFusionPart(page, 'SCENE01P2');
    await atFusionEditor(page, projectIdB, 0);
    const stB = await cam(page);
    assert.ok(stB.canvas && stB.vis === 'visible', 'project B must keep the real canvas visible');
    stB.target.forEach((v, i) => near(v, 0, 0.001, 'B target ' + i));
    assert.equal(stB.zoom, '1', 'B zoom must be the fresh 1');
    assert.notEqual(JSON.stringify(stB.target), JSON.stringify(aFinal.target), 'B must not inherit A target');
    await shot('08-isolation.png');
  });

  r.status = 'PASS';
} catch (e) {
  failure = e; r.status = 'FAIL'; r.error = String(e);
  if (page) try { await shot('failure.png'); } catch { }
} finally {
  r.pageErrors = errors;
  try { await browser?.close(); } catch { }
  await writeFile(out + '/report.json', JSON.stringify(r, null, 1) + '\n');
}
if (failure) throw failure;
