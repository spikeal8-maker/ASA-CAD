import assert from 'node:assert/strict';
import { createFusionPart, saveFusionDocument } from '../m3/FusionBrowserHarness.mjs';
import { home, makeXYRectangleSketch, openExtrude, waitReady, addTopCircleSketch, openCutFromExtrude,
  measure, near } from '../m3/fusion-solid-flow-support.mjs';

export async function checkExtrudePreview(browser, phone) {
  const desktop = { width: 1440, height: 900 };
  const size = phone ? { width: 390, height: 844 } : desktop;
  const page = await browser.newPage({ viewport: desktop, isMobile: phone, hasTouch: phone });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(20000);
  const hit = locator => phone ? locator.tap() : locator.click();
  const ghost = page.locator('.extrude-preview');
  const input = ghost.locator('input');
  const arrow = ghost.locator('.extrude-arrow');
  const canvas = page.getByTestId('cad-viewport').locator('canvas');
  const shot = label => page.screenshot({ path: 'artifacts/launcher-browser/preview-' + label + (phone ? '-phone' : '') + '.png' });
  const mode = name => page.locator('.part-editor-select').selectOption(name);
  const span = async (operation, start, length) => {
    await page.locator('.extrude-preview[data-operation="' + operation + '"][data-start="' + start
      + '"][data-length="' + length + '"]').waitFor();
  };
  const drag = async field => {
    const original = Number(await field.inputValue());
    const { x, y, dx, dy } = await arrow.evaluate(node => {
      const rect = node.getBoundingClientRect();
      const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
      const m = new DOMMatrix(getComputedStyle(node).transform);
      if (document.elementFromPoint(x, y) !== node) throw Error('The arrow is obscured');
      return { x, y, dx: -m.c * 18, dy: -m.d * 18 };
    });
    if (phone) {
      const touch = await page.context().newCDPSession(page);
      const fire = (type, p) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [p] : [] });
      await fire('touchStart', { x, y });
      await fire('touchMove', { x: x + dx, y: y + dy });
      await fire('touchEnd');
      await touch.detach();
    } else {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + dx, y + dy, { steps: 4 });
      await page.mouse.up();
    }
    await page.waitForFunction(initial => Number(document.querySelector('.extrude-preview')?.dataset.length) > initial, original);
    near(Number(await field.inputValue()), Number(await input.inputValue()), 'drag and panel');
  };
  const onModel = async value => {
    await hit(input);
    await input.fill(value);
    await input.press('Enter');
  };
  try {
    await page.goto(home, { waitUntil: 'networkidle', timeout: 45000 });
    const id = await createFusionPart(page, 'Предпросмотр выдавливания');
    await makeXYRectangleSketch(page, 60, 40);
    const viewport = page.locator('[data-testid="cad-viewport"][data-camera-position]');
    const originalPose = await viewport.evaluate(({ dataset: d }) =>
      [d.cameraPosition, d.cameraTarget, d.cameraUp].join(',').split(',').map(Number));
    assert.equal(originalPose.length, 9);
    const fusion = await openExtrude(page);
    await page.setViewportSize(size);
    await span('add', 0, 10);
    const target = await canvas.elementHandle();
    const height = fusion.getByLabel('Расстояние', { exact: true });
    await height.fill('15');
    await span('add', 0, 15);
    await shot('fusion');
    await drag(height);
    await hit(input);
    await input.fill('0');
    await fusion.locator('.live-commit:disabled').waitFor();
    assert.equal(await input.getAttribute('aria-invalid'), 'true');
    await onModel('12,5');
    await span('add', 0, 12.5);
    assert.equal(await height.inputValue(), '12.5');
    await fusion.getByLabel('Направление').selectOption('reverse');
    await span('add', -12.5, 12.5);
    await fusion.getByLabel('Направление').selectOption('symmetric');
    await span('add', -6.25, 12.5);
    assert.ok(await target.evaluate(node => node.isConnected), 'height edits must reuse the canvas');
    await hit(fusion.getByRole('button', { name: 'Отмена', exact: true }));
    await ghost.waitFor({ state: 'detached' });
    assert.equal(await page.locator('.cad-app').getAttribute('data-feature-count'), '0');

    await page.waitForFunction(expected => {
      const d = document.querySelector('[data-testid="cad-viewport"]')?.dataset;
      if (!d?.cameraPosition) return false;
      const current = [d.cameraPosition, d.cameraTarget, d.cameraUp].join(',').split(',').map(Number);
      return expected.every((x, i) => Math.abs(x - current[i]) < .001);
    }, originalPose);
    await mode('kompas');
    await hit(page.locator('.k-command-ribbon [data-command-id="part.extrude"]').first());
    await span('add', 0, 10);
    const panel = page.locator('.k-pp');
    if (phone && !await panel.isVisible()) await hit(page.locator('.k-mobile-navigation').getByRole('button', { name: 'Параметры' }));
    const distance = panel.getByLabel('Расстояние, мм', { exact: true });
    await distance.fill('0');
    await ghost.waitFor({ state: 'hidden' });
    await distance.fill('14');
    await span('add', 0, 14);
    await shot('kompas');
    await drag(distance);
    await onModel('10');
    await span('add', 0, 10);
    await hit(panel.locator('.k-pp-ok'));
    await waitReady(page, 1);
    await ghost.waitFor({ state: 'detached' });
    assert.equal(await page.getByTestId('cad-viewport').getAttribute('data-bounds'), '-30,-20,0,30,20,10');

    await page.setViewportSize(desktop);
    await mode('fusion');
    await addTopCircleSketch(page, 16);
    const cut = await openCutFromExtrude(page);
    await page.setViewportSize(size);
    await span('cut', -10, 10);
    assert.ok(await arrow.isHidden(), 'through-all uses the full body, not a draggable limit');
    await shot('through');
    await cut.getByLabel('Протяжённость').selectOption('blind');
    await span('cut', -5, 5);
    const depth = cut.getByLabel('Глубина', { exact: true });
    await drag(depth);
    await onModel('4');
    await span('cut', -4, 4);
    assert.equal(await depth.inputValue(), '4');
    await shot('blind');
    await hit(cut.locator('.live-commit'));
    await waitReady(page, 2);
    await ghost.waitFor({ state: 'detached' });
    const saved = (await saveFusionDocument(page, id)).document;
    near(measure(saved, 'extrude-preview').volume, 24000 - 256 * Math.PI, 'confirmed blind cut', .001);
    assert.deepEqual(errors, []);
    console.log('Fusion + KOMPAS live extrusion and cut preview PASS', phone);
  } catch (error) {
    await shot('error');
    console.log(errors, (await page.locator('body').innerText()).slice(-420));
    throw error;
  } finally {
    await page.close();
  }
}
