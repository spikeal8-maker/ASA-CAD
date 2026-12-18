import assert from 'node:assert/strict';
import {
  assertMeasure, assertNoPageErrors, bounds, circleSketch, commitRevolve, createFusionPart, home,
  launchFusionBrowser, newFusionPage, openRevolve, prepareOut, reopenFusion, saved, shot, waitClean,
} from './fusion-revolve-support.mjs';

const eq = assert.deepEqual, ok = assert.ok, PI = Math.PI;
const errorText = 'Угол вращения должен быть больше 0° и не превышать 360°.';
prepareOut();
const browser = await launchFusionBrowser();
try {
  const { page, errors } = await newFusionPage(browser);
  await page.goto(home, { waitUntil: 'networkidle' });
  const projectId = await createFusionPart(page, 'Fusion Revolve');

  await page.locator('.live-top [data-native-group="SolidCreatePanel"]').click();
  const menu = page.locator('.live-menu').first();
  await menu.waitFor();
  const menuItem = menu.locator('[data-native-menu-command="Revolve"]');
  ok(await menuItem.isDisabled());
  assert.match(await menuItem.getAttribute('title'), /Создайте и завершите эскиз/);
  assert.match(await menuItem.innerText(), /Вращение/);
  await page.keyboard.press('Escape');
  await menu.waitFor({ state: 'detached' });

  const sk1 = await circleSketch(page, [0, 20], 10);
  const sketchDoc = await saved(page, projectId);
  eq([sketchDoc.sketches.length, sketchDoc.features.length, sketchDoc.bodies.length], [1, 0, 0]);

  let p = await openRevolve(page);
  eq(await p.getAttribute('role'), 'dialog');
  eq(await p.getAttribute('aria-label'), 'Элемент вращения');
  eq(await p.getAttribute('data-command'), 'part.revolve');
  eq(await p.getAttribute('data-revolve-operation'), 'add');
  const profile = p.locator('[data-testid="revolve-profile"]');
  eq(await profile.getAttribute('data-revolve-profile-id'), sk1);
  eq((await profile.innerText()).trim(), 'Эскиз 1');
  const angle = p.locator('[data-revolve-field="angle"]');
  eq(await angle.inputValue(), '360');
  eq(await p.locator('[data-revolve-operation-select]').inputValue(), 'add');
  ok(await p.locator('option[value="cut"]').getAttribute('disabled') !== null);
  eq(await p.locator('[data-revolve-axis-select]').inputValue(), 'horizontal');
  eq(await p.locator('[data-revolve-direction="forward"]').getAttribute('aria-pressed'), 'true');
  eq(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Угол');
  const commit = p.locator('.live-commit'), error = p.locator('[role="alert"]');
  for (const bad of ['0', '-5', '361', '']) {
    await angle.fill(bad);
    await page.waitForTimeout(80);
    ok(await commit.isDisabled(), `OK disabled for "${bad}"`);
    eq(await error.innerText(), errorText);
    eq(await angle.getAttribute('aria-invalid'), 'true');
  }
  await shot(page, '01-revolve-validation.png');
  await angle.fill('360');
  ok(await commit.isEnabled());
  await page.keyboard.press('Escape');
  await p.waitFor({ state: 'detached' });
  eq(await page.evaluate(() => document.activeElement?.matches('.cad-app')), true, 'focus restored after Escape');
  eq(await saved(page, projectId), sketchDoc, 'Escape must not change the document');

  // Search opens the same panel; collapse, partial reverse prime and commit.
  p = await openRevolve(page, 'search');
  await p.getByRole('button', { name: 'Свернуть параметры' }).click();
  ok(!(await angle.isVisible()));
  await p.getByRole('button', { name: 'Развернуть параметры' }).click();
  ok(await angle.isVisible());
  eq(await p.locator('[data-revolve-axis-select] option').allTextContents(), ['Горизонтальная ось', 'Вертикальная ось']);
  await angle.fill('180');
  await p.locator('[data-revolve-direction="reverse"]').click();
  eq(await p.locator('[data-revolve-direction="reverse"]').getAttribute('aria-pressed'), 'true');
  eq(await p.locator('[data-revolve-direction="forward"]').getAttribute('aria-pressed'), 'false');
  await commitRevolve(page, p);
  await waitClean(page, 1);
  const first = await saved(page, projectId);
  eq(first.features.map(f => [f.type, f.name]), [['revolve', 'Элемент вращения 1']]);
  eq(first.features[0].parameters, { sketchId: sk1, angle: 180, axis: 'horizontal', reverse: true });
  eq(first.bodies.length, 1);
  assertMeasure(first, {
    volume: 500 * PI * PI, bounds: bounds(-5, -25, -25, 5, 25, 0), featureCount: 1, stableReferenceCount: 0,
  }, 'partial-reverse');
  await shot(page, '02-revolve-half.png');

  // Undo/redo and save/reopen keep exact intent and B-Rep.
  await page.locator('.live-quickbuttons [data-command-id="system.undo"]').click();
  await waitClean(page, 0);
  eq(await saved(page, projectId), sketchDoc);
  await page.locator('.live-quickbuttons [data-command-id="system.redo"]').click();
  await waitClean(page, 1);
  eq(await saved(page, projectId), first);
  await reopenFusion(page, projectId, 1, 1);
  eq(await saved(page, projectId), first);
  assertMeasure(first, { volume: 500 * PI * PI, bounds: bounds(-5, -25, -25, 5, 25, 0), featureCount: 1 }, 'reopened');

  // Additive full revolve unions into the body as a larger enclosing torus.
  const sk2 = await circleSketch(page, [0, 20], 20, 2);
  p = await openRevolve(page);
  eq((await p.locator('[data-testid="revolve-profile"]').innerText()).trim(), 'Эскиз 2');
  await commitRevolve(page, p);
  await waitClean(page, 2);
  const union = await saved(page, projectId);
  eq(union.features.map(f => [f.type, f.name]), [['revolve', 'Элемент вращения 1'], ['revolve', 'Элемент вращения 2']]);
  eq(union.features[1].parameters, { sketchId: sk2, angle: 360, axis: 'horizontal' });
  eq(union.bodies.length, 1);
  assertMeasure(union, {
    volume: 4000 * PI * PI, bounds: bounds(-10, -30, -30, 10, 30, 30), featureCount: 2,
  }, 'union-full');

  // Cut switches the panel to part.cutRevolve and hollows the torus.
  const sk3 = await circleSketch(page, [0, 20], 4, 3);
  p = await openRevolve(page);
  await p.locator('[data-revolve-operation-select]').selectOption('cut');
  eq(await p.getAttribute('data-command'), 'part.cutRevolve');
  eq(await p.getAttribute('aria-label'), 'Вырезать вращением');
  eq(await p.getAttribute('data-revolve-operation'), 'cut');
  assert.match(await p.locator('.live-param-note').innerText(), /вычитается/);
  await commitRevolve(page, p);
  await waitClean(page, 3);
  const cut = await saved(page, projectId);
  eq(cut.features.map(f => [f.type, f.name]), [
    ['revolve', 'Элемент вращения 1'], ['revolve', 'Элемент вращения 2'], ['cut-revolve', 'Вырезать вращением 1'],
  ]);
  eq(cut.features[2].parameters, { sketchId: sk3, angle: 360, axis: 'horizontal' });
  eq(cut.bodies.length, 1);
  assertMeasure(cut, {
    volume: 3840 * PI * PI, bounds: bounds(-10, -30, -30, 10, 30, 30), featureCount: 3,
  }, 'cut-inner');
  await shot(page, '03-revolve-cut.png');

  // Runtime straddle rejection keeps the panel open and rolls back cleanly.
  await circleSketch(page, [0, 0], 10, 4);
  const beforeFail = await saved(page, projectId);
  p = await openRevolve(page);
  await p.locator('.live-commit').click();
  await error.waitFor({ timeout: 120000 });
  assert.match(await error.innerText(), /ось вращения пересекает профиль/);
  ok(await p.isVisible(), 'failed commit keeps the panel open');
  eq(await p.getAttribute('data-command'), 'part.revolve');
  eq(await saved(page, projectId), beforeFail, 'failed commit leaves no partial feature');
  await p.getByRole('button', { name: 'Отмена', exact: true }).click();
  await p.waitFor({ state: 'detached' });
  eq(await page.locator('.cad-app').getAttribute('data-feature-count'), '3');
  await page.locator('.live-quickbuttons [data-command-id="system.undo"]').click();
  await waitClean(page, 3);
  await page.locator('.live-quickbuttons [data-command-id="system.redo"]').click();
  await waitClean(page, 3);
  assertNoPageErrors(errors, 'fusion revolve');
  console.log('Fusion Revolve desktop browser PASS');
} finally {
  await browser.close();
}
