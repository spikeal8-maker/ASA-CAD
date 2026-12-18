import assert from 'node:assert/strict';

export const eq = assert.equal, ok = assert.ok;
export const PM = '[data-testid="fusion-sketch-fillet-panel"]';
export const FS = '[data-testid="fusion-sketch-fillet-status"]';
export const IA = '[data-testid="cad-sketch-interaction"][data-tool="sketch.fillet"]';
export const EMPTY_REASON = /Создайте два отрезка эскиза/;
export const filletBtn = page => page.locator('.live-sketch-ribbon [data-native-command="FilletSketchCmd"][data-command-id="sketch.fillet"]');
export const modMenu = page => page.locator('.live-sketch-ribbon [data-sketch-group="SketchModifyPanel"]');
export const filletItem = page => page.locator('.live-sketch-menu [data-native-menu-command="FilletSketchCmd"]');
export const surface = page => page.locator(IA);
export const panel = page => page.locator(PM);
export const status = page => page.locator(FS);
export const radiusInput = page => page.locator(`${PM} [data-fillet-field="radius"]`);
export const okBtn = page => page.locator(`${PM} [data-fillet-commit="true"]`);
export const cancelBtn = page => page.locator(`${PM} [data-fillet-cancel="true"]`);
export const alert = page => page.locator(`${PM} [data-fillet-error="true"]`);
export const preview = page => page.locator(`${IA} [data-fillet-preview-group="true"]`);
export const previewArc = page => page.locator(`${IA} [data-fillet-preview-arc="true"]`);

export async function searchFillet(page, query = 'Скругление') {
  await page.locator('.live-search').fill(query);
  const result = page.locator('.live-search-results [data-command-id="sketch.fillet"]');
  await result.waitFor();
  return result;
}
export function near(actual, expected, tolerance = 1e-6, label = 'value') {
  assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance,
    `${label}: expected ${expected}, got ${actual}`);
}
export function pointNear(actual, expected, label = 'point', tolerance = 0.1) {
  near(actual[0], expected[0], tolerance, `${label}.x`);
  near(actual[1], expected[1], tolerance, `${label}.y`);
}
export function linesOf(doc) {
  return doc.sketches[0].entities.filter(entity => entity.type === 'line');
}
export function arcOf(doc) {
  const arc = doc.sketches[0].entities.find(entity => entity.type === 'arc');
  assert.ok(arc, 'fillet arc must exist');
  return arc;
}
export function assertFilletGeometry(doc, expected, label = 'fillet', tolerance = 1e-4) {
  const entities = doc.sketches[0].entities;
  eq(entities.length, 3, `${label}: two lines plus one fillet arc`);
  const arc = arcOf(doc);
  pointNear(arc.data.center, expected.center, `${label} arc center`, tolerance);
  near(arc.data.radius, expected.radius, tolerance, `${label} arc radius`);
  near(arc.data.endAngle - arc.data.startAngle, Math.PI / 2, tolerance, `${label} arc sweep`);
  pointNear(entities[0].data.from, expected.aFrom, `${label} line A from`, tolerance);
  pointNear(entities[0].data.to, expected.aTo, `${label} line A to`, tolerance);
  pointNear(entities[1].data.from, expected.bFrom, `${label} line B from`, tolerance);
  pointNear(entities[1].data.to, expected.bTo, `${label} line B to`, tolerance);
  return JSON.stringify(doc.sketches);
}
export async function expectOpen(page) {
  await surface(page).waitFor();
  await panel(page).waitFor();
  await status(page).waitFor();
  eq(await panel(page).getAttribute('data-command'), 'sketch.fillet', 'panel command');
  eq(await filletBtn(page).getAttribute('aria-pressed'), 'true', 'ribbon pressed');
}
export async function expectClosed(page, label) {
  await panel(page).waitFor({ state: 'detached' });
  await surface(page).waitFor({ state: 'detached' });
  await status(page).waitFor({ state: 'detached' });
  eq(await filletBtn(page).getAttribute('aria-pressed'), 'false', `${label}: pressed false`);
  eq(await page.evaluate(() => document.activeElement?.matches('.cad-app') === true), true,
    `${label}: focus restored`);
}
export const attached = locator => locator.waitFor({ state: 'attached' });
export async function pickPair(page, click, firstPoint, secondPoint, ids = null) {
  await click(firstPoint, 250);
  await attached(surface(page).locator('[data-fillet-selected="first"]'));
  if (ids) eq(await panel(page).getAttribute('data-fillet-first'), ids[0], 'first line id bound');
  eq(await alert(page).count(), 0, 'valid first pick clears error');
  await click(secondPoint, 250);
  await attached(surface(page).locator('[data-fillet-selected="second"]'));
  await attached(surface(page).locator('[data-fillet-preview-line="first"]'));
  await attached(preview(page));
  await attached(previewArc(page));
  if (ids) eq(await panel(page).getAttribute('data-fillet-second'), ids[1], 'second line id bound');
  eq(await panel(page).getAttribute('data-fillet-valid'), 'true', 'pair is valid');
  eq(await okBtn(page).isEnabled(), true, 'OK enabled for valid pair');
  eq(await status(page).getAttribute('data-fillet-preview'), 'true', 'status advertises preview');
}
export async function assertInvalidRadii(page, values) {
  for (const [value, pattern] of values) {
    await radiusInput(page).fill(value);
    await alert(page).waitFor();
    ok(pattern.test(await alert(page).textContent()), `radius ${value} error`);
    eq(await preview(page).count(), 0, `radius ${value} clears preview`);
    eq(await okBtn(page).isDisabled(), true, `radius ${value} disables OK`);
  }
}
export async function addLinearDimension(page, entityId, value) {
  const entity = page.locator(`[data-testid="cad-sketch-overlay"] [data-sketch-entity-id="${entityId}"]`).first();
  const box = await entity.boundingBox();
  assert.ok(box, 'line entity overlay must be measurable');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.locator(`.cad-app[data-selected-sketch-entity-id="${entityId}"]`).waitFor();
  await page.locator('.live-sketch-ribbon [data-sketch-group="SketchCreatePanel"]').click();
  await page.locator('.live-sketch-menu[data-menu-level="0"] [data-native-menu-command="SketchDimension"]').click();
  await page.locator('.live-sketch-menu[data-menu-level="1"] [data-command-id="dimension.linear"]').click();
  const input = page.locator('.live-parameters input').first();
  await input.waitFor();
  await input.fill(String(value));
  await page.locator('.live-parameters .live-commit').click();
  await page.locator('.live-parameters').waitFor({ state: 'detached' });
}
