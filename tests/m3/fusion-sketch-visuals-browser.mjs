import assert from 'node:assert/strict';
import {
  activateFusionArc, activateFusionCircle, assertNoPageErrors, cancelFusionArc, createFusionPart,
  createFusionXYSketch, launchFusionBrowser, newFusionPage, saveFusionDocument,
} from './FusionBrowserHarness.mjs';
const eq = assert.deepEqual, ok = assert.ok, match = assert.match;
const base = new URL(process.env.ASA_CAD_SHELL_URL ?? 'http://127.0.0.1:8212/').href;
const br = await launchFusionBrowser(), { page: p, errors } = await newFusionPage(br);
const same = async (sel, keys, exp) => {
  const got = await p.locator(sel).first().evaluate((e, keys) => {
    const c = getComputedStyle(e), r = e.getBoundingClientRect(), o = { w: Math.round(r.width * 10) / 10 };
    for (const k of keys) o[k] = c[k];
    return o;
  }, keys);
  eq(keys.map(k => got[k]), exp);
  return got;
};
const gp = pt => p.evaluate(pt => {
  const m = document.querySelector('[data-sketch-layer="grid"] > g').getScreenCTM(), s = new DOMPoint(pt[0], -pt[1]).matrixTransform(m);
  return { x: s.x, y: s.y };
}, pt);
const clk = async pt => { const q = await gp(pt); await p.mouse.click(q.x, q.y); };
const move = async (pt, dx = 0, dy = 0) => { const q = await gp(pt); await p.mouse.move(q.x + dx, q.y + dy); };
let projectId;
try {
  await p.goto(base, { waitUntil: 'networkidle' });
  projectId = await createFusionPart(p, 'Fusion sketch visuals');
  await createFusionXYSketch(p);
  const g = await p.evaluate(() => {
    const q = s => document.querySelector(s), c = e => getComputedStyle(e), l = q('[data-grid-label-axis="x"]');
    return [
      Number(q('[data-sketch-layer="grid"]').dataset.gridMinorStep), Number(q('[data-sketch-layer="grid"]').dataset.gridMajorStep),
      [...document.querySelectorAll('[data-grid-label-axis="x"]')].map(e => Number(e.dataset.gridLabelValue)).join(),
      c(q('[data-grid-kind="minor"]')).stroke, c(q('[data-grid-kind="major"]')).stroke,
      c(q('[data-sketch-axis="x"]')).stroke, c(q('[data-sketch-axis="y"]')).stroke, c(l).fill, c(q('[data-sketch-origin-ring]')).stroke,
    ];
  });
  eq(g.slice(0, 2), [5, 25]); ok(g[2].split(',').length >= 5 && g[2].split(',').every(v => +v % 25 === 0));
  eq(g.slice(3, 9), ['rgb(238, 238, 238)', 'rgb(222, 222, 222)', 'rgb(232, 151, 151)', 'rgb(151, 232, 151)', 'rgb(75, 75, 75)', 'rgb(162, 162, 162)']);
  await p.locator('.live-sketch-ribbon [data-native-command="ShapeRectangleTwoPoint"]').click();
  await clk([-35, 15]); await move([5, 45]); await p.waitForTimeout(80); await clk([5, 45]);
  await p.locator('[data-testid="cad-sketch-overlay"][data-entity-count="4"]').waitFor();
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.waitForTimeout(150);
  await same('.cad-sketch-overlay-entity.line', ['stroke', 'strokeWidth', 'strokeLinecap', 'strokeLinejoin'], ['rgb(0, 165, 232)', '1.75px', 'round', 'round']);
  const prof = await p.evaluate(() => {
    const s = document.querySelector('[data-sketch-layer="profiles"]');
    return [s.getAttribute('data-closed-profile'), s.querySelector('[data-sketch-profile-fill]')?.getAttribute('fill-opacity'),
      s.querySelector('[data-sketch-profile-hatch]')?.getAttribute('fill'), !!s.querySelector('pattern line')];
  });
  eq(prof, ['true', '0.15', 'url(#asa-sketch-profile-hatch)', true]);
  const pt = await same('.cad-sketch-point-endpoint', ['fill', 'stroke'], ['rgb(255, 255, 255)', 'rgb(78, 92, 101)']);
  ok(pt.w > 4.5 && pt.w < 8.5, `point size ${pt.w}`);
  ok(await p.locator('.cad-sketch-constraint-badge').count() >= 4);
  await same('.cad-sketch-constraint-badge rect', ['stroke'], ['rgb(47, 125, 90)']);
  ok(['H', 'V', '●'].includes(await p.locator('.cad-sketch-constraint-badge text').first().textContent()));
  const e1 = await p.locator('.cad-sketch-overlay-entity.line').first().boundingBox();
  await p.mouse.click(e1.x + e1.width / 2, e1.y + e1.height / 2);
  await p.locator('.cad-sketch-selection-highlight.selected').waitFor({ state: 'attached' });
  await same('.cad-sketch-selection-highlight.selected', ['stroke', 'strokeWidth'], ['rgb(47, 143, 224)', '3px']);
  const e2 = await p.locator('.cad-sketch-overlay-entity.line').nth(1).boundingBox();
  await p.mouse.move(e2.x + e2.width / 2, e2.y + e2.height / 2); await p.waitForTimeout(60);
  await same('.cad-sketch-selection-hit-target:hover', ['stroke'], ['rgba(0, 165, 232, 0.15)']);
  await p.locator('.live-search').fill('Линейный размер');
  await p.locator('.live-search-results [data-command-id="dimension.linear"]').click();
  const panel = p.locator('.live-parameters[data-command="dimension.linear"]');
  await panel.waitFor(); await panel.locator('.live-commit').click();
  await p.locator('[data-sketch-dimension-id]').waitFor({ state: 'attached' });
  const dim = await p.evaluate(() => {
    const e = document.querySelector('[data-sketch-dimension-id]');
    return [e.querySelectorAll('[data-dimension-extension]').length, e.querySelectorAll('[data-dimension-arrow]').length,
      e.querySelector('.cad-sketch-dimension-unit')?.textContent, e.getAttribute('data-dimension-presentation'),
      e.querySelector('.cad-sketch-dimension-text').textContent];
  });
  eq(dim.slice(0, 4), [2, 2, 'мм', 'linear']);
  match(dim[4], /40[.,]00\s*мм$/);
  await same('[data-dimension-extension]', ['stroke', 'strokeWidth'], ['rgb(85, 97, 104)', '1px']);
  await same('[data-dimension-line]', ['stroke', 'strokeWidth'], ['rgb(29, 35, 38)', '1.1px']);
  await p.locator('[data-sketch-dimension-id] .cad-sketch-dimension-text').hover(); await p.waitForTimeout(60);
  await same('[data-sketch-dimension-id] .cad-sketch-dimension-line', ['stroke'], ['rgb(0, 134, 201)']);
  await same('[data-sketch-dimension-id] .cad-sketch-dimension-text', ['fill'], ['rgb(0, 107, 158)']);
  await p.mouse.move(700, 800);
  await activateFusionCircle(p); await clk([20, -20]); await move([40, -20]);
  await p.locator('[data-testid="sketch-circle-ghost"]').waitFor();
  await same('[data-testid="sketch-circle-ghost"]', ['stroke', 'strokeWidth', 'strokeDasharray'], ['rgb(52, 59, 64)', '1.25px', 'none']);
  await same('[data-testid="sketch-circle-radius-line"]', ['stroke', 'strokeDasharray'], ['rgb(109, 139, 153)', '3px, 3px']);
  await same('[data-testid="sketch-circle-center"]', ['fill', 'stroke'], ['rgb(255, 255, 255)', 'rgb(47, 111, 143)']);
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.waitForTimeout(120);
  await activateFusionArc(p); await clk([-20, -20]); await clk([-5, -20]); await move([-20, -5]);
  await p.locator('[data-testid="sketch-arc-ghost"]').waitFor();
  await same('[data-testid="sketch-arc-ghost"]', ['stroke', 'strokeWidth'], ['rgb(52, 59, 64)', '1.25px']);
  await cancelFusionArc(p);
  await p.locator('.live-sketch-ribbon [data-command-id="sketch.line"]').click();
  await p.locator('[data-testid="part-model-stage"][data-line-solver-ready="true"]').waitFor();
  await clk([-45, -20]); await move([-35, 15], 3, 3); await p.waitForTimeout(220);
  await p.locator('[data-testid="sketch-line-ghost"]').waitFor();
  await same('[data-testid="sketch-line-anchor"]', ['fill', 'stroke', 'strokeWidth'], ['rgb(255, 255, 255)', 'rgb(0, 165, 232)', '1.6px']);
  await same('[data-testid="sketch-line-ghost"]', ['stroke', 'strokeWidth', 'strokeDasharray'], ['rgb(52, 59, 64)', '1.25px', 'none']);
  const styled = await p.locator('.live-line-value').first().evaluate(e => { const c = getComputedStyle(e); return [c.borderTopColor, c.boxShadow]; });
  eq(styled[0], 'rgb(0, 165, 232)');
  match(styled[1], /rgb\(0, 165, 232\) 0px 0px 0px 1px/);
  await same('.live-line-value > span', ['color'], ['rgb(102, 117, 125)']);
  await p.locator('[data-sketch-layer="snap"][data-snap-kind]').waitFor({ state: 'attached' });
  await same('.cad-sketch-snap-square', ['stroke', 'strokeWidth'], ['rgb(224, 123, 34)', '1.5px']);
  await p.keyboard.press('Escape');
  const doc = (await saveFusionDocument(p, projectId)).document;
  eq([doc.sketches.length, doc.sketches[0].entities.length, doc.dimensions.length, doc.features.length], [1, 4, 1, 0]);
  assertNoPageErrors(errors, 'Fusion sketch visuals');
  console.log('PASS');
} finally {
  await br.close();
}
