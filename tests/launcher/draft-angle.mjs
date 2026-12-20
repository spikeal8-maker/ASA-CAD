import assert from 'node:assert/strict';
import { createFusionPart } from '../m3/FusionBrowserHarness.mjs';
import { home, makeXYRectangleSketch, openExtrude, commitPanel, waitReady, clickWorld, near } from '../m3/fusion-solid-flow-support.mjs';

export async function checkDraftAngle(browser, phone) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, isMobile: phone, hasTouch: phone });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(10000);
  const panel = page.locator('.draft-angle[data-command="part.draft"]');
  const view = page.getByTestId('cad-viewport');
  const hit = locator => phone ? locator.tap() : locator.click();
  const entry = name => hit(page.locator('.k-mi[aria-label="' + name + '"]'));
  const menu = name => hit(page.locator('[data-menu="' + name + '"]'));
  const command = async (group, name) => { await menu(group); await entry(name); };
  const switchMode = async mode => {
    await page.locator('.part-editor-select').selectOption(mode);
    await view.locator('canvas').waitFor();
  };
  const ready = async (count, refs) => {
    await page.locator('.cad-app[data-feature-count="' + count + '"][data-recompute-status="clean"]'
      + '[data-stable-reference-count="' + refs + '"]').waitFor();
    await view.locator('canvas').waitFor();
  };
  const snapshot = label => page.screenshot({ path: 'artifacts/launcher-browser/draft-' + label + (phone ? '-phone' : '') + '.png' });
  const angle = panel.getByLabel('Угол уклона');
  const setPlane = value => panel.getByLabel('Опорная плоскость').selectOption(value);
  const select = async (slot, point) => {
    await hit(panel.locator('[data-draft-pick="' + slot + '"]'));
    await clickWorld(page, point, phone);
    await panel.locator('[data-draft-pick="' + slot + '"][data-selected=true]').waitFor();
  };
  const commit = async refs => {
    await hit(panel.locator('.live-commit'));
    await panel.waitFor({ state: 'hidden' });
    await ready(2, refs);
  };
  try {
    await page.goto(home, { waitUntil: 'networkidle', timeout: 45000 });
    const id = await createFusionPart(page, 'Уклон грани');
    await makeXYRectangleSketch(page, 60, 40);
    const extrusion = await openExtrude(page);
    await extrusion.getByRole('spinbutton', { name: 'Расстояние', exact: true }).fill('10');
    await commitPanel(page, extrusion);
    await waitReady(page, 1);
    await switchMode('kompas');
    if (phone) await page.setViewportSize({ width: 390, height: 844 });
    await hit(page.locator('.k-qa [data-qa=iso]'));
    await page.waitForFunction(() => Math.abs(Number(document.querySelector('[data-testid="cad-viewport"]').dataset.cameraPosition.split(',')[0])) > 1);
    const side = async () => Math.sign(Number((await view.getAttribute('data-camera-position')).split(',')[0]));
    const x = await side();
    await clickWorld(page, [30*x, 0, 5], phone);
    await command('Моделирование', 'Дополнительные элементы');
    await entry('Уклон');
    await panel.waitFor();
    await panel.locator('[data-draft-pick="target"][data-selected=true]').waitFor();
    await setPlane('YZ');
    await hit(panel.locator('.live-commit'));
    await panel.getByRole('alert').filter({hasText: 'перпендикулярна'}).waitFor();
    await ready(1, 0);
    await setPlane('XY');
    await select('target', [30*x, 0, 5]);
    await angle.fill('0');
    assert.equal(await panel.locator('.live-commit').isDisabled(), true);
    await angle.fill('10');
    await hit(panel.getByLabel('Обратное направление'));
    assert.equal(await angle.inputValue(), '-10');
    await snapshot('kompas');
    await commit(1);
    const bounds = (await view.getAttribute('data-bounds')).split(',').map(Number);
    near(bounds[3] - bounds[0], 60 + 10 * Math.tan(Math.PI / 18), 'outward draft', .001);
    await command('Правка', 'Отменить');
    await ready(1, 0);
    await command('Правка', 'Повторить');
    await ready(2, 1);
    assert.deepEqual((await view.getAttribute('data-bounds')).split(',').map(Number), bounds);
    await command('Правка', 'Отменить');
    await ready(1, 0);
    await switchMode('fusion');
    await page.locator('.live-search').fill('Уклон');
    await hit(page.locator('.live-search-results [data-command-id="part.draft"]'));
    await panel.waitFor();
    await setPlane('face');
    await select('fixed', [0, 0, 10]);
    await select('target', [30 * await side(), 0, 5]);
    await angle.fill('10');
    await snapshot('fusion');
    await commit(2);
    await switchMode('kompas');
    await command('Файл', 'Сохранить');
    const saved = await page.waitForFunction(id => {
      const state = JSON.parse(localStorage.getItem('asa-cad-local-project:' + id + ':state'));
      const doc = state?.serializedDocument && JSON.parse(state.serializedDocument);
      return doc?.features?.at(-1)?.type === 'draft' && doc;
    }, id);
    const doc = await saved.jsonValue();
    assert.deepEqual(doc.features.at(-1).parameters, { angle: 10, plane: 'face' });
    assert.deepEqual(doc.features.at(-1).inputReferences, doc.stableReferences.map(ref => ref.id));
    await page.reload();
    await ready(2, 2);
    await command('Диагностика', 'МЦХ модели');
    const volume = Number(await page.locator('.k-measure [data-measure=volume]').getAttribute('data-value'));
    near(volume, 24000 - 2000 * Math.tan(Math.PI / 18), 'inward draft volume after reload', .001);
    await snapshot('result');
    assert.deepEqual(errors, []);
    console.log('KOMPAS + Fusion draft, undo/redo, reopen PASS', phone, volume);
  } catch (error) {
    await snapshot('error');
    console.log(errors, (await page.locator('body').innerText()).slice(-420));
    throw error;
  } finally {
    await page.close();
  }
}
