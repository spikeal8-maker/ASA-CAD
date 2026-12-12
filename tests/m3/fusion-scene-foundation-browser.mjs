import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { assertNoPageErrors, createFusionPart, launchFusionBrowser, newFusionPage, saveFusionDocument } from './FusionBrowserHarness.mjs';
import { addCircle, cam, finish, geomCheck, makeSketch, navigationCheck, near, ok } from './fusion-scene-foundation-support.mjs';

const home = new URL(process.env.ASA_CAD_SHELL_URL ?? 'http://127.0.0.1:8090/').href;
const out = process.env.ASA_FUSION_SCENE_EVIDENCE_DIR ?? 'test-results/fusion-scene-foundation';
const r = { task: 'FUS/SCENE01', status: 'RUNNING', url: home, cases: [], screenshots: [], pageErrors: [] };
let browser, page, errors, projectId, docId, sketchId, failure;
const shot = n => page.screenshot({ path: path.join(out, n) }).then(() => r.screenshots.push(n));
async function step(name, fn) {
  const it = { name, status: 'RUNNING' }; r.cases.push(it);
  try { await fn(it); assertNoPageErrors(errors, name); it.status = 'PASS'; }
  catch (e) { it.status = 'FAIL'; it.error = String(e.message ?? e); throw e; }
}
const cube = () => page.locator('[data-testid="live-viewcube"]');
const stage = () => page.locator('[data-testid="part-model-stage"]');
const overlay = () => page.locator('[data-testid="cad-sketch-overlay"]');
try {
  await mkdir(out, { recursive: true });
  r.gitHead = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  browser = await launchFusionBrowser();
  ({ page, errors } = await newFusionPage(browser));
  await page.goto(home, { waitUntil: 'networkidle' });
  projectId = await createFusionPart(page, 'SCENE01');

  await step('Fresh Solid: real scene, planes, cube', async () => {
    const st = await cam(page);
    assert.ok(st.canvas && st.vis === 'visible', 'fresh Solid must render the real canvas');
    for (const key of ['position', 'target', 'up']) {
      assert.ok(st[key] && st[key].length === 3 && st[key].every(Number.isFinite), `fresh Solid host camera ${key} must be real`);
    }
    assert.equal(st.planes, 'XY,XZ,YZ', 'origin planes must be registered');
    assert.equal(await cube().getAttribute('data-camera-ready'), 'true', 'ViewCube must be ready');
    await shot('01-fresh-solid.png');
  });

  await step('XY circle D40 (20,10) before Finish', async () => {
    await makeSketch(page, 'XY');
    await addCircle(page);
    const saved = await saveFusionDocument(page, projectId);
    docId = saved.document.documentId;
    const xy = saved.document.sketches.find(s => s.support === 'XY');
    sketchId = xy.id;
    assert.equal(xy.entities[0].type, 'circle');
    near(xy.entities[0].data.center[0], 20, 0.15, 'cx');
    near(xy.entities[0].data.center[1], 10, 0.15, 'cy');
    near(xy.entities[0].data.diameter, 40, 0.001, 'd');
  });

  await step('Finish (before Extrude): read-only scene + projected sketch', async () => {
    await finish(page);
    assert.ok((await stage().getAttribute('class')).includes('fusion-readonly-sketch'), 'Fusion read-only stage must mount');
    assert.equal(await stage().getAttribute('data-sketch-context'), 'read-only');
    assert.equal(await stage().getAttribute('data-sketch-id'), sketchId, 'same persisted sketch id');
    await geomCheck(page, 'XY');
    assert.equal(await overlay().getAttribute('data-camera-ready'), 'true');
    assert.equal(await cube().getAttribute('data-camera-ready'), 'true');
    await shot('02-readonly-projected.png');
  });

  await step('Navigation: orbit, pan, wheel, fit, cube face, home, context', async () => {
    await navigationCheck(page);
    await shot('03-navigation.png');
  });

  for (const plane of ['XZ', 'YZ']) {
    await step(plane + ': sketch on the actual plane, Finish, projected geometry', async () => {
      await makeSketch(page, plane);
      await addCircle(page);
      await finish(page);
      assert.equal(await stage().getAttribute('data-sketch-support'), plane);
      assert.equal(await stage().getAttribute('data-sketch-context'), 'read-only');
      await geomCheck(page, plane);
      assert.equal(await overlay().getAttribute('data-camera-ready'), 'true');
    });
  }

  await step('Extrude 20 → real solid; save/home/continue; undo/redo', async () => {
    await page.locator('.live-timeline button[data-timeline-sketch]').first().click();
    await stage().waitFor();
    await overlay().waitFor();
    await finish(page);
    await page.locator('.live-top [data-native-command="Extrude"]').click();
    const panel = page.locator('.live-parameters[data-command="part.extrude"]');
    await panel.getByRole('spinbutton', { name: 'Расстояние', exact: true }).fill('20');
    await panel.locator('.live-commit').click();
    await page.locator('.cad-app[data-feature-count="1"][data-runtime-status="ready"]').waitFor({ timeout: 120_000 });
    const st = await cam(page);
    assert.ok(st.canvas && st.vis === 'visible' && ok(st), 'solid must keep the real navigable camera');
    const saved = await saveFusionDocument(page, projectId);
    assert.equal(saved.document.features.length, 1);
    assert.equal(saved.document.bodies.length, 1);
    assert.equal(saved.document.documentId, docId, 'same document id');
    const xy = saved.document.sketches.find(s => s.id === sketchId);
    near(xy.entities[0].data.center[0], 20, 0.15, 'saved cx');
    near(xy.entities[0].data.center[1], 10, 0.15, 'saved cy');
    near(xy.entities[0].data.diameter, 40, 0.001, 'saved d');
    await shot('04-solid.png');
    await page.locator('.live-quickbuttons [data-command-id="system.undo"]').click();
    await page.locator('.cad-app[data-feature-count="0"]').waitFor();
    await page.locator('.live-quickbuttons [data-command-id="system.redo"]').click();
    await page.locator('.cad-app[data-feature-count="1"]').waitFor();
    await saveFusionDocument(page, projectId);
    await page.locator('[aria-label="ASA CAD — на главную"]').click();
    await page.locator('[data-testid="three-mode-launcher"]').waitFor();
    await page.locator('.asa-launcher-project', { hasText: 'SCENE01' }).click();
    await page.locator('.cad-app[data-feature-count="1"][data-runtime-status="ready"]').waitFor({ timeout: 120_000 });
    const reopened = await saveFusionDocument(page, projectId);
    assert.equal(reopened.document.features.length, 1);
    assert.equal(reopened.document.bodies.length, 1);
    assert.equal(reopened.document.documentId, docId, 'reopened document id must be stable');
    await shot('05-reopened.png');
  });

  r.status = 'PASS';
} catch (e) {
  failure = e; r.status = 'FAIL'; r.error = String(e.message ?? e);
  if (page) { try { await shot('failure.png'); } catch { } }
} finally {
  r.pageErrors = errors;
  try { await browser?.close(); } catch { }
  await writeFile(path.join(out, 'report.json'), JSON.stringify(r, null, 1) + '\n');
}
if (failure) throw failure;
