import assert from 'node:assert/strict';
import {
  activateFusionArc, assertNoPageErrors, cancelFusionArc, createFusionPart, createFusionXYSketch,
  launchFusionBrowser, newFusionPage, saveFusionDocument, savedFusionProject,
} from './FusionBrowserHarness.mjs';

const base = process.env.ASA_CAD_SHELL_URL ?? 'http://127.0.0.1:8090/';
const rad = degree => degree * Math.PI / 180;
const polar = (center, radius, degree) => [
  center[0] + radius * Math.cos(rad(degree)), center[1] + radius * Math.sin(rad(degree)),
];
const near = (actual, expected, tolerance, label) => assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance,
  `${label}: expected ${expected}, got ${actual}`);
const browser = await launchFusionBrowser();
const { page, errors } = await newFusionPage(browser);
try {
  await page.goto(base, { waitUntil: 'networkidle' });
  const projectId = await createFusionPart(page, 'Fusion Arc numeric');
  await createFusionXYSketch(page);
  const snap = page.locator('.live-sketch-palette [data-sketch-option="snap"]');
  if (await snap.isChecked()) await snap.uncheck();
  await activateFusionArc(page);
  const panel = page.locator('.live-parameters[data-command="sketch.arc"]');
  const layer = page.locator('[data-testid="cad-sketch-interaction"][data-tool="arc"]');
  const overlay = page.locator('[data-testid="cad-sketch-overlay"]');
  const field = key => panel.locator(`[data-arc-field="${key}"]`);
  const phase = value => page.locator(`[data-testid="cad-sketch-interaction"][data-tool="arc"][data-arc-phase="${value}"]`).waitFor();
  const set = (key, value) => field(key).fill(String(value));
  const enter = (key = 'y') => field(key).press('Enter');
  const count = async value => {
    await page.locator(`[data-testid="cad-sketch-overlay"][data-entity-count="${value}"]`).waitFor();
  };
  const screen = world => layer.evaluate((svg, point) => {
    if (!(svg instanceof SVGSVGElement)) throw new Error('Arc interaction layer is not SVG');
    const matrix = (svg.firstElementChild ?? svg).getScreenCTM();
    if (!matrix) throw new Error('Arc interaction layer has no screen transform');
    const at = new DOMPoint(point[0], -point[1]).matrixTransform(matrix);
    return { x: at.x, y: at.y };
  }, world);
  const move = async world => { const at = await screen(world); await page.mouse.move(at.x, at.y); await page.waitForTimeout(35); };
  const click = async world => { const at = await screen(world); await page.mouse.click(at.x, at.y); await page.waitForTimeout(70); };
  const sweep = async expected => {
    await page.waitForTimeout(50);
    near(Number((await field('sweep').inputValue()).replace(',', '.')), expected, 1.2, 'displayed sweep');
  };

  // Error input stays in the shared draft without creating geometry.
  await set('x', '-'); await enter('x');
  await panel.locator('[role="alert"]').waitFor();
  assert.equal(await layer.getAttribute('data-arc-phase'), 'awaiting-center');
  assert.equal(await overlay.getAttribute('data-entity-count'), '0');
  assert.equal(await field('x').getAttribute('aria-invalid'), 'true');

  // 1. Numeric CCW quarter with edited radius; Enter commits and resets for repeat.
  await set('x', 20); await set('y', 10); await enter(); await phase('awaiting-start');
  assert.equal(await field('radius').count(), 1, 'radius field must appear after center');
  await set('radius', 15);
  assert.equal(await panel.locator('.live-param-lock').getAttribute('aria-pressed'), 'true');
  await set('x', 30); await set('y', 10); await enter(); await phase('awaiting-end');
  await set('x', 20); await set('y', 25); await sweep(90);
  assert.match(await page.locator('[data-testid="sketch-arc-ghost"]').getAttribute('d'), /A 15 15 /);
  await enter(); await phase('awaiting-center'); await count(1);

  // 2. Pointer CW quarter with numeric radius lock, using the same active tool.
  await set('x', 0); await set('y', 0); await enter(); await phase('awaiting-start');
  await set('radius', 12);
  await panel.getByRole('button', { name: 'Снять фиксацию радиуса', exact: true }).click();
  assert.equal(await panel.locator('.live-param-lock').getAttribute('aria-pressed'), 'false');
  await set('radius', 12);
  assert.equal(await panel.locator('.live-param-lock').getAttribute('aria-pressed'), 'true');
  await move([12, 0]); await click([12, 0]); await phase('awaiting-end');
  await move(polar([0, 0], 12, -45)); await move(polar([0, 0], 12, -90)); await sweep(90);
  await click(polar([0, 0], 12, -90)); await phase('awaiting-center'); await count(2);

  // 3. Pointer sweep crossing 0 degrees: 350 -> 370.
  await set('x', 8); await set('y', -6); await enter(); await phase('awaiting-start');
  await set('radius', 10);
  await move(polar([8, -6], 10, 350)); await click(polar([8, -6], 10, 350)); await phase('awaiting-end');
  for (const angle of [355, 5, 10]) await move(polar([8, -6], 12, angle));
  await sweep(20);
  await click(polar([8, -6], 12, 10)); await phase('awaiting-center'); await count(3);

  // 4. Pointer large arc 0 -> 270 CCW.
  await set('x', 4); await set('y', 5); await enter(); await phase('awaiting-start');
  await set('radius', 20);
  await move(polar([4, 5], 20, 0)); await click(polar([4, 5], 20, 0)); await phase('awaiting-end');
  for (const angle of [60, 120, 180, 240, 270]) await move(polar([4, 5], 23, angle));
  await sweep(270);
  await click(polar([4, 5], 23, 270)); await phase('awaiting-center'); await count(4);

  await page.locator('.live-quickbuttons [data-command-id="system.undo"]').click(); await count(3);
  await page.locator('.live-quickbuttons [data-command-id="system.redo"]').click(); await count(4);

  const saved = await saveFusionDocument(page, projectId);
  const document = saved.document;
  const arcs = document.sketches[0].entities;
  assert.equal(arcs.length, 4, 'every committed arc must be one document entity');
  assert.ok(arcs.every(entity => entity.type === 'arc'));
  assert.deepEqual([document.constraints, document.dimensions], [[], []],
    'transient numeric Arc input must not create constraints or driving dimensions');
  const check = (index, center, radius, start, span, tolerance = 0.02) => {
    const data = arcs[index].data;
    near(data.center[0], center[0], tolerance, `arc${index} center x`);
    near(data.center[1], center[1], tolerance, `arc${index} center y`);
    near(data.radius, radius, 0.01, `arc${index} radius`);
    near(data.startAngle, rad(start), tolerance, `arc${index} start angle`);
    near(data.endAngle - data.startAngle, rad(span), tolerance, `arc${index} canonical sweep`);
  };
  check(0, [20, 10], 15, 0, 90, 0.005);
  check(1, [0, 0], 12, 270, 90);
  check(2, [8, -6], 10, 350, 20);
  check(3, [4, 5], 20, 0, 270);

  // Cancel closes the tool without changing the saved geometry.
  await cancelFusionArc(page);
  const after = await savedFusionProject(page, projectId);
  assert.deepEqual(after.document.sketches[0].entities, arcs);
  assertNoPageErrors(errors, 'Fusion Arc numeric');
  console.log('ASA-CAD Fusion Arc numeric PASS');
} finally {
  await browser.close();
}
