import assert from 'node:assert/strict';
import { COMMIT, FIELD, openParams } from '../m2/shell-selectors.mjs';
import { assertFinishedScene } from '../m2/finished-sketch.mjs';

export async function captureFinishedSketch(page, phase, shot) {
  await page.getByRole('button', { name: /Создать эскиз/i }).click();
  const legacy = phase === 'before';
  await page.getByText(legacy ? 'Плоскость построения' : 'Опорный объект', { exact: true }).waitFor();
  await page.getByRole('button', { name: /XY/ }).click();
  await page.locator(COMMIT).click();
  await page.getByText('Эскиз 1', { exact: true }).waitFor();
  await page.getByRole('button', { name: /Прямоугольник/i }).click();
  if (legacy) await page.locator('.content-area.panel-closed').waitFor();
  else await page.locator('.k-content.k-collapsed, .k-content[data-panel-tab="params"]').waitFor();
  await openParams(page);
  for (const [label, expected] of [['Ширина', '60'], ['Высота', '40']]) {
    const input = page.locator(FIELD).filter({ hasText: label }).locator('input');
    assert.equal(await input.inputValue(), expected);
  }
  await page.locator(COMMIT).click();
  await page.locator('[data-testid="sketch-solve-status"][data-solve-status="solved"]').waitFor();
  if (legacy) await page.getByRole('button', { name: /Завершить эскиз/ }).click();
  else await page.locator('[data-command-id="sketch.finish"]').first().click();
  await page.getByText('Эскиз завершен', { exact: true }).waitFor();
  const stage = page.locator('[data-sketch-context="read-only"]');
  await stage.locator('[data-testid="cad-sketch-overlay"][data-entity-count="4"]').waitFor();
  if (!legacy) await assertFinishedScene(page);
  const scene = await stage.evaluate(node => ({
    support: node.dataset.sketchSupport,
    canvases: node.querySelectorAll('canvas').length,
    planes: node.querySelector('.cad-viewport')?.dataset.referencePlanes ?? '',
    edgeCount: node.querySelectorAll('line[data-sketch-entity-id]').length,
  }));
  assert.equal(scene.edgeCount, 4);
  return shot(page, phase + '/finished-sketch-1920x1080.png', 1920, 1080, scene);
}
