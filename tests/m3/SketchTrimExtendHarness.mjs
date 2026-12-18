import assert from 'node:assert/strict';
import { near, quick } from './FusionMeasureHarness.mjs';
import { saveFusionDocument } from './FusionBrowserHarness.mjs';
import { waitSolvedOverlay } from './M3BrowserHarness.mjs';

export const eq = assert.equal, ok = assert.ok;
export const OV = '[data-testid="cad-sketch-overlay"]';
export const ST = '[data-testid="fusion-trim-extend-status"]';
export const IA = '[data-testid="cad-sketch-interaction"]';
export const trimBtn = page => page.locator('.live-sketch-ribbon [data-native-command="TrimSketchCmd"][data-command-id="sketch.trim"]');
export const extendItem = page => page.locator('.live-sketch-menu [data-native-menu-command="ExtendSketchCmd"]');
export const surface = (page, tool) => page.locator(`${IA}[data-tool="${tool}"]`);
export const status = (page, tool) => page.locator(`${ST}[data-trim-extend-tool="${tool}"]`);
export const solved = (page, count) => waitSolvedOverlay(page, count, 'trim/extend');

export async function gridClick(page, point, wait = 120) {
  const screen = await page.evaluate(pt => {
    const matrix = document.querySelector('[data-sketch-layer=grid] > g').getScreenCTM();
    const p = new DOMPoint(pt[0], -pt[1]).matrixTransform(matrix);
    return { x: p.x, y: p.y };
  }, point);
  await page.mouse.click(screen.x, screen.y);
  await page.waitForTimeout(wait);
}

export async function addTrimExtendLine(page, from, to, count) {
  await page.locator('.live-sketch-ribbon [data-native-command="DrawPolyline"][data-command-id="sketch.line"]').click();
  await surface(page, 'line').waitFor();
  await page.locator('[data-testid="part-model-stage"][data-line-solver-ready="true"]').waitFor();
  await gridClick(page, from);
  await gridClick(page, to, 220);
  await solved(page, count);
  await page.keyboard.press('Escape');
  await page.locator('.live-workarea[data-active-command=""]').waitFor();
}

export async function readDocument(page, projectId) {
  return (await saveFusionDocument(page, projectId)).document;
}
export const linesOf = document => document.sketches[0].entities.filter(entity => entity.type === 'line');
export function pointNear(actual, expected, label) {
  near(actual[0], expected[0], 0.1, `${label} x`);
  near(actual[1], expected[1], 0.1, `${label} y`);
}
export const openModifyMenu = page => page.locator('.live-sketch-ribbon [data-sketch-group="SketchModifyPanel"]').click();

export async function closeWithEscape(page, tool) {
  await page.keyboard.press('Escape');
  await surface(page, tool).waitFor({ state: 'detached' });
  await status(page, tool).waitFor({ state: 'detached' });
  eq(await page.evaluate(() => document.activeElement?.matches('.cad-app') === true), true, 'focus restored');
  eq(await trimBtn(page).getAttribute('aria-pressed'), 'false');
}

export { quick };
