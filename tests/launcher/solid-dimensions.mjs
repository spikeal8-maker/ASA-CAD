import assert from 'node:assert/strict';
import { COMMIT, FIELD, QUICK, openParams } from '../m2/shell-selectors.mjs';

export async function verifySolidDimension(page, { create, createSketch, stored, homeButton, atHome, atEditor }) {
  const title = 'Launcher CI — параметрическая пластина';
  const id = await create('kompas', title);
  const width = mm => page.locator('[data-dimension-id]', { hasText: `Ширина: ${mm} мм` }).first();
  const bounds = async mm => {
    await width(mm).waitFor();
    await page.waitForFunction(value => {
      const box = document.querySelector('[data-testid="cad-viewport"]')?.getAttribute('data-bounds')?.split(',').map(Number);
      return document.querySelector('.cad-app')?.getAttribute('data-recompute-status') === 'clean' &&
        box?.length === 6 && [value, 40, 10].every((n, i) => Math.abs(box[i + 3] - box[i] - n) < 1e-4);
    }, mm, { timeout: 60_000 });
  };
  async function reopen(mode, mm) {
    await homeButton().click();
    await atHome();
    const label = mode === 'kompas' ? 'Компас' : 'Fusion';
    await page.getByRole('button', { name: 'Открыть проект — ' + label, exact: true }).click();
    await page.getByRole('dialog').getByRole('button').filter({ hasText: title }).click();
    await atEditor(mode, id, 1);
    await bounds(mm);
  }

  await createSketch(1);
  await page.getByRole('button', { name: /Прямоугольник/i }).click();
  await openParams(page);
  await page.locator(FIELD).filter({ hasText: 'Ширина' }).locator('input').waitFor();
  await page.locator(COMMIT).click();
  await page.locator('[data-testid="sketch-solve-status"][data-solve-status="solved"]').waitFor();
  await page.locator('[data-command-id="sketch.finish"]').first().click();
  await page.getByRole('button', { name: /Элемент выдавливания/i }).click();
  await page.locator(COMMIT).click();
  await bounds(60);
  await page.locator(QUICK + ' [data-command-id="system.save"]').first().click();
  await page.getByText('Сохранено', { exact: true }).first().waitFor();
  const before = (await stored(id)).document;
  await reopen('fusion', 60);
  assert.deepEqual((await stored(id)).document, before);

  const input = page.getByLabel('Значение', { exact: true }).first();
  const editorFocused = () => page.locator('.cad-app:focus').waitFor();
  await width(60).click();
  await input.fill('90');
  await input.press('Escape');
  await input.waitFor({ state: 'hidden' });
  await editorFocused();
  await bounds(60);
  await width(60).click();
  assert.equal(await input.inputValue(), '60');
  await input.fill('80');
  await page.locator('button.live-commit').click();
  await bounds(80);
  await editorFocused();
  await page.keyboard.press('Control+KeyZ');
  await bounds(60);
  await page.keyboard.press('Control+Shift+KeyZ');
  await bounds(80);
  await width(80).click();
  await input.fill('85');
  await input.press('Enter');
  await bounds(85);
  await editorFocused();
  await page.locator('.live-quickbuttons [data-command-id="system.undo"]').click();
  await bounds(80);
  await page.locator('.live-quickbuttons [data-command-id="system.redo"]').click();
  await bounds(85);
  await page.locator('.live-quickbuttons [data-command-id="system.save"]').click();
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key))?.launcher?.mode === 'fusion',
    'asa-cad-local-project:' + id + ':state');
  const after = (await stored(id)).document;
  assert.equal(after.documentId, before.documentId);
  assert.deepEqual(after.features, before.features);
  assert.equal(after.dimensions.find(d => d.name === 'width').value, 85);
  await reopen('kompas', 85);
  assert.deepEqual((await stored(id)).document, after);
}
