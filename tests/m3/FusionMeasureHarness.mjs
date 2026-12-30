import assert from 'node:assert/strict';
import {
  activateFusionArc, activateFusionCircle, atFusionEditor, cancelFusionArc, createFusionPart,
  createFusionXYSketch, fusionLauncher,
} from './FusionBrowserHarness.mjs';

export const near = (actual, expected, tolerance = 1e-6, label = 'value') => assert.ok(
  Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance,
  `${label}: expected ${expected}, got ${actual}`,
);
export const quick = (page, id) => page.locator(`.live-quickbuttons [data-command-id="${id}"]`);
export const panel = page => page.locator('[data-testid="fusion-measure-panel"]');
export const metric = async (page, key) => Number(await panel(page).locator(`[data-measure="${key}"]`).getAttribute('data-value'));
export const expectMetrics = async (page, expected) => {
  for (const [key, value] of Object.entries(expected)) {
    const [target, tolerance] = Array.isArray(value) ? value : [value, 1e-6];
    near(await metric(page, key), target, tolerance, key);
  }
};
export const waitMetric = (page, key, expected, tolerance = 1e-6) => page.waitForFunction(({ key, expected, tolerance }) => {
  const node = document.querySelector(`[data-testid="fusion-measure-panel"] [data-measure="${key}"]`);
  if (!node) return false;
  const value = Number(node.getAttribute('data-value'));
  return Number.isFinite(value) && Math.abs(value - expected) <= tolerance;
}, { key, expected, tolerance });
export const waitStatus = (page, status) => page.locator(`[data-testid="fusion-measure-panel"][data-measure-status="${status}"]`).waitFor({ timeout: 120_000 });

export const openRibbon = async page => {
  const button = page.locator('[data-native-command="MeasureCommand"][data-command-id="part.measure"]').first();
  assert.equal(await button.isEnabled(), true, 'MeasureCommand must be enabled');
  await button.click();
  await panel(page).waitFor();
};
export const openSearch = async page => {
  await page.locator('.live-search').fill('Измерить');
  const result = page.locator('.live-search-results button').filter({ hasText: 'Измерить' }).first();
  await result.waitFor();
  assert.equal(await result.isEnabled(), true, 'Measure search result must be enabled');
  await result.click();
  await panel(page).waitFor();
};
export const dismiss = async (page, how = 'close') => {
  if (how === 'escape') await page.keyboard.press('Escape');
  else if (how === 'footer') await page.locator('.live-measure-done').click();
  else await page.locator('.live-measure-close').click();
  await panel(page).waitFor({ state: 'detached' });
};
export const part = async (page, base, title) => {
  await page.goto(base, { waitUntil: 'networkidle' });
  return createFusionPart(page, title);
};
export const noSnap = async page => {
  const snap = page.locator('.live-sketch-palette [data-sketch-option="snap"]');
  if (await snap.isChecked()) await snap.uncheck();
};
export const rectangle = async (page, width, height) => {
  await page.locator('.live-sketch-ribbon [data-native-command="ShapeRectangleTwoPoint"][data-command-id="sketch.rectangle"]').click();
  const panel = page.locator('.live-parameters[data-command="sketch.rectangle"]');
  await panel.locator('[data-rectangle-field="width"]').fill(String(width));
  await panel.locator('[data-rectangle-field="height"]').fill(String(height));
  await panel.locator('[data-rectangle-field="height"]').press('Enter');
  await panel.waitFor({ state: 'detached' });
  await page.locator('[data-testid="cad-sketch-overlay"][data-entity-count="4"]').waitFor();
};
export const finishExtrude = async (page, distance) => {
  await page.locator('[data-palette-command="sketch.finish"]').click();
  await page.locator('.live-workarea[data-workspace="solid"]').waitFor();
  await page.locator('.live-top [data-native-command="Extrude"]').click();
  const panel = page.locator('.live-parameters[data-command="part.extrude"]');
  await panel.getByLabel('Расстояние', { exact: true }).fill(String(distance));
  await panel.locator('.live-commit').click();
  await page.locator('.cad-app[data-feature-count="1"][data-recompute-status="clean"]').waitFor({ timeout: 120_000 });
};
export const circle = async (page, center, diameter, count) => {
  await activateFusionCircle(page);
  const surface = page.locator('[data-testid="cad-sketch-interaction"][data-tool="circle"]');
  const point = await surface.evaluate((svg, c) => {
    const matrix = (svg.firstElementChild ?? svg).getScreenCTM();
    const p = new DOMPoint(c[0], -c[1]).matrixTransform(matrix);
    return { x: p.x, y: p.y };
  }, center);
  await page.mouse.click(point.x, point.y);
  await page.locator('.live-parameters[data-command="sketch.circle"] [data-circle-field="diameter"]').fill(String(diameter));
  await page.keyboard.press('Enter');
  await page.locator('.live-parameters[data-command="sketch.circle"]').waitFor({ state: 'detached' });
  await page.locator(`[data-testid="cad-sketch-overlay"][data-entity-count="${count}"]`).waitFor();
};
export const arc = async (page, center, radius, start, end, count) => {
  await activateFusionArc(page);
  const panel = page.locator('.live-parameters[data-command="sketch.arc"]');
  const field = key => panel.locator(`[data-arc-field="${key}"]`);
  const pair = async (x, y) => {
    await field('x').fill(String(x));
    await field('y').fill(String(y));
    await field('y').press('Enter');
    await page.waitForTimeout(80);
  };
  await pair(center[0], center[1]);
  await field('radius').fill(String(radius));
  await pair(start[0], start[1]);
  await pair(end[0], end[1]);
  await page.locator(`[data-testid="cad-sketch-overlay"][data-entity-count="${count}"]`).waitFor();
  await cancelFusionArc(page);
};
export const clickEntity = async (page, index) => {
  const target = page.locator('[data-testid="cad-sketch-selection-layer"] [data-sketch-select-id]').nth(index);
  const point = await target.evaluate(node => {
    const matrix = node.getScreenCTM();
    const local = node.getPointAtLength(node.getTotalLength() / 2);
    const p = new DOMPoint(local.x, local.y).matrixTransform(matrix);
    return { x: p.x, y: p.y };
  });
  await page.mouse.click(point.x, point.y);
  await page.waitForTimeout(120);
};
export const addLine = async (page, length, angle) => {
  const gridPoint = (x, y) => page.evaluate(([x, y]) => {
    const matrix = document.querySelector('[data-sketch-layer="grid"]').firstElementChild.getScreenCTM();
    const p = new DOMPoint(x, -y).matrixTransform(matrix);
    return { x: p.x, y: p.y };
  }, [x, y]);
  await page.locator('.live-sketch-ribbon [data-command-id="sketch.line"]').click();
  await page.locator('[data-testid="part-model-stage"][data-line-solver-ready="true"]').waitFor();
  const start = await gridPoint(-30, -20);
  await page.mouse.click(start.x, start.y);
  await page.waitForTimeout(100);
  const move = await gridPoint(-20, -15);
  await page.mouse.move(move.x, move.y);
  await page.locator('[data-testid="fusion-line-dynamic-input"]').waitFor();
  await page.locator('[data-testid="fusion-line-length-input"]').fill(String(length));
  await page.locator('[data-testid="fusion-line-angle-input"]').fill(String(angle));
  await page.waitForTimeout(80);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(220);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  if (await page.locator('.live-workarea[data-active-command="sketch.line"]').count()) await page.keyboard.press('Escape');
  await page.locator('.live-workarea[data-active-command=""]').waitFor();
};
export const addLinearDimension = async (page, value) => {
  await page.locator('.live-search').fill('Линейный размер');
  const result = page.locator('.live-search-results button').filter({ hasText: 'Линейный размер' }).first();
  await result.waitFor();
  assert.equal(await result.isEnabled(), true, 'Linear dimension must be enabled for selected line');
  await result.click();
  const panel = page.locator('.live-parameters[data-command="dimension.linear"]');
  await panel.waitFor();
  await panel.locator('input[type="number"]').fill(String(value));
  await panel.locator('.live-commit').click();
  await panel.waitFor({ state: 'detached' });
};
export const editFirstDimension = async (page, value) => {
  const row = page.locator('.live-tree [data-dimension-id]').first();
  await row.waitFor();
  await row.click();
  const panel = page.locator('.live-parameters[data-command="dimension.edit"]');
  await panel.waitFor();
  await panel.locator('input[type="number"]').fill(String(value));
  await panel.locator('.live-commit').click();
  await panel.waitFor({ state: 'detached' });
  await page.waitForFunction(v => [...document.querySelectorAll('.live-tree [data-dimension-id]')]
    .some(node => node.textContent?.includes(String(v))), value);
};
export const homeAndContinue = async (page, title, id, sketches = 1) => {
  await page.locator('.live-quickbar .live-brand').click();
  await fusionLauncher(page).waitFor();
  await fusionLauncher(page).getByRole('button', { name: `Продолжить: ${title}`, exact: true }).click();
  await atFusionEditor(page, id, sketches);
};
export const breakExtrudedSketch = async page => {
  await page.locator('[data-timeline-sketch]').first().click();
  await page.locator('.live-workarea[data-workspace="sketch"]').waitFor();
  await page.locator('[data-testid="cad-sketch-overlay"][data-entity-count="4"]').waitFor();
  await clickEntity(page, 0);
  await page.locator('.cad-app').focus();
  await page.keyboard.press('Delete');
  await page.locator('[data-testid="cad-sketch-overlay"][data-entity-count="3"]').waitFor();
  await page.locator('[data-palette-command="sketch.finish"]').click();
  await page.locator('.live-workarea[data-workspace="solid"]').waitFor();
};
export { createFusionXYSketch };
