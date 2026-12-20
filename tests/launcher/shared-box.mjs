import assert from 'node:assert/strict';

export async function verifySharedBox(page, { id, saved }, { stored, artifacts }) {
  const selector = page.getByLabel('Редактор детали', { exact: true });
  const button = name => page.getByRole('button', { name, exact: true });
  const original = saved.document;
  const sketch = original.sketches[0].id;
  const width = original.dimensions.find(d => d.name === 'width').id;
  const show = async mode => {
    await selector.selectOption(mode);
    await page.waitForURL(url => url.pathname.endsWith('/' + mode + '/' + id));
    await page.locator('[data-mode="' + mode + '"] .cad-app[data-sketch-count="1"]').waitFor();
  };
  const bounds = async x => {
    await page.waitForFunction(size => {
      const box = document.querySelector('[data-testid="cad-viewport"]')?.getAttribute('data-bounds')?.split(',').map(Number);
      return document.querySelector('.cad-app')?.getAttribute('data-recompute-status') === 'clean' &&
        box?.length === 6 && [-size / 2, -20, 0, size / 2, 20, 10].every((n, i) => Math.abs(box[i] - n) < 1e-4);
    }, x, { timeout: 60000 });
  };
  const field = page.locator('[data-dimension-id="' + width + '"]').first();
  const previous = await page.locator('.a3-stage canvas').elementHandle();
  const canRelease = await previous.evaluate(el => !!el.getContext('webgl2')?.getExtension('WEBGL_lose_context'));
  await show('kompas');
  if (canRelease) {
    await page.waitForFunction(canvas => !canvas.isConnected && canvas.getContext('webgl2').isContextLost(), previous);
  }
  await previous.dispose();
  await page.locator('.k-tree-panel [data-sketch-id="' + sketch + '"]').click();
  await page.locator('.k-tree-panel[data-selected-sketch-id="' + sketch + '"]').waitFor();
  await bounds(60);
  await page.screenshot({ path: artifacts + '/06-assembly-sketch.png' });
  await show('fusion');
  await field.click();
  const value = page.getByLabel('Значение', { exact: true }).first();
  assert.equal(await value.inputValue(), '60');
  await value.fill('80');
  await page.locator('button.live-commit').click();
  await bounds(80);
  await page.screenshot({ path: artifacts + '/07-fusion-80.png' });
  await show('vassalite');
  await bounds(80);
  assert.match(await field.innerText(), /80 мм/);
  await button('Отменить').click();
  await bounds(60);
  await button('Повторить').click();
  await bounds(80);
  assert.equal((await stored(id)).raw, saved.raw);
  await button('Сохранить').click();
  await page.locator('.a3-editor[data-document-dirty="false"]').waitFor();
  const edited = (await stored(id)).document;
  const expected = structuredClone(original);
  expected.dimensions.find(d => d.id === width).value = 80;
  assert.deepEqual(edited, expected, 'only the shared driving value can change');
  await page.reload();
  await bounds(80);
  await page.screenshot({ path: artifacts + '/08-box-80.png' });
  await field.click();
  const input = page.getByRole('spinbutton', { name: 'Ширина X' });
  await input.fill('94');
  await input.press('Escape');
  await bounds(80);
  await field.click();
  await input.fill('65');
  await button('Применить').click();
  await bounds(65);
  await show('fusion');
  await bounds(65);
  assert.match(await field.innerText(), /65 мм/);
  await show('kompas');
  await button('Раскладка окна').click();
  await page.locator('.k-mi[aria-label="Переменные"]').click();
  const parameter=page.locator('.k-var-table [data-variable-id="'+width+'"]');
  assert.match(await parameter.innerText(),/65 мм/);
  await parameter.click();
  const numeric = page.locator(':is(.numeric-field, .k-pp-row)').filter({ hasText: 'Размер' }).locator('input');
  assert.equal(await numeric.inputValue(), '65');
  await numeric.fill('60');
  await button('Применить').click();
  await bounds(60);
  await show('vassalite');
  await bounds(60);
  await button('Сохранить').click();
  await page.locator('.a3-editor[data-document-dirty="false"]').waitFor();
  assert.deepEqual((await stored(id)).document, original);
  const inches = await page.evaluate(id => {
    const key = 'asa-cad-local-project:' + id + ':state';
    const record = JSON.parse(localStorage.getItem(key));
    record.serializedDocument = JSON.stringify({ ...JSON.parse(record.serializedDocument), units: 'inch' });
    const bytes = JSON.stringify(record);
    localStorage.setItem(key, bytes);
    return bytes;
  }, id);
  await page.reload();
  await page.getByRole('heading', { name: 'ASA 3D поддерживает детали в миллиметрах' }).waitFor();
  assert.equal(await page.locator('.a3-measure, .a3-plane, [data-dimension-id]').count(), 0);
  assert.equal(await button('Брусок').count(), 0);
  assert.equal((await stored(id)).raw, inches);
}
