import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import * as THREE from '../../vendor/toubkal/node_modules/three/build/three.module.js';

import { chromium } from '../../vendor/toubkal/node_modules/playwright-core/index.mjs';

// This cylinder is already tessellated. Measurements must still be taken
// from the analytic B-Rep rather than the much coarser viewport triangles.
export async function checkMeasurements(browser, phone) {
  const shape = 'Цилиндр';
  const viewport = phone ? { width: 390, height: 844 } : { width: 1440, height: 900 };
  const page = await browser.newPage({ viewport, isMobile: phone, hasTouch: phone });
  const hit = loc => phone ? loc.tap() : loc.click();
  const click = name => hit(page.getByRole('button', { name, exact: true }));
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(30000);
  try {
    await page.goto(process.env.ASA_CAD_SHELL_URL ?? 'http://127.0.0.1:8090/');
    await click('Создать проект — ASA 3D');
    await page.getByLabel('Название проекта', { exact: true }).fill('Измерения · ' + shape);
    await click('Создать и открыть');
    const stage = page.locator('.a3-stage canvas');
    await stage.waitFor();
    await click(shape);
    await hit(stage);
    await page.locator('.a3-editor[data-objects="1"][data-recompute-status="clean"]').waitFor({ timeout: 60000 });
    await page.locator('.part-editor-select').selectOption('kompas');
    const canvas = page.locator('.k-work-area [data-bounds*=","] canvas');
    await canvas.waitFor({ timeout: 60000 });
    const quick = key => hit(page.locator('.k-qa [data-qa="' + key + '"]'));
    await quick('fit');
    await quick('iso');
    await page.mouse.move(1, 1);
    const view=page.getByTestId('cad-viewport');
    const measure=async name=>{
      await hit(page.locator('[data-menu="Диагностика"]'));
      await hit(page.locator('.k-mi[aria-label="'+name+'"]'));
    };
    const panel=page.locator('.k-measure');
    const close=()=>hit(panel.getByRole('button',{name:'Закрыть измерения'}));
    await measure('МЦХ модели');
    await panel.waitFor({timeout:15000});
    const read = async (name, expected, unit) => {
      const row = panel.locator('[data-measure="'+name+'"]');
      const value = Number(await row.getAttribute('data-value', { timeout: 20000 }));
      console.log(viewport.width, name, value);
      assert.ok(Math.abs(value - expected) < .0001, name + ' expected ' + expected + ' got ' + value);
      assert.ok((await row.textContent()).endsWith(' ' + unit));
    };
    for (const key of ['X','Y','Z']) await read(key,24,'мм');
    const volume = Math.PI * 12 ** 2 * 24;
    await read('volume',volume,'мм³');
    const density = panel.getByLabel('Плотность, г/см³');
    await density.fill('7,85');
    await read('mass',volume * 7.85 / 1000,'г');
    const rect = await panel.boundingBox();
    assert.ok(rect.x >= 0 && rect.x + rect.width <= viewport.width);
    assert.ok(rect.y >= 0 && rect.y + rect.height <= viewport.height);
    assert.ok(await panel.evaluate(node => node.scrollWidth <= node.clientWidth));
    await density.fill('-1');
    await panel.getByRole('alert').waitFor();
    assert.equal(await panel.locator('[data-measure="mass"]').count(),0);
    await density.fill('2.7');
    await read('mass',volume * 2.7 / 1000,'г');
    await close();
    await measure('Площадь');
    await view.locator('canvas.selection-face').waitFor({timeout:15000});
    await hit(canvas);
    await read('area',2 * Math.PI * 12 * 24,'мм²');
    await read('radius',12,'мм');
    await close();
    await measure('Длина ребра');
    await view.locator('canvas.selection-edge').waitFor({timeout:15000});
    const box = await canvas.boundingBox();
    const vector = async key => (await view.getAttribute('data-camera-'+key)).split(',').map(Number);
    const camera = new THREE.PerspectiveCamera(34, box.width / box.height, .01, 5000);
    camera.position.set(...await vector('position'));
    camera.up.set(...await vector('up'));
    camera.lookAt(new THREE.Vector3(...await vector('target')));
    camera.updateMatrixWorld();
    const p = new THREE.Vector3(0,-12,24).project(camera);
    const position={x:(p.x+1)*box.width/2,y:(1-p.y)*box.height/2};
    if(phone) await canvas.tap({position});
    else await canvas.click({position});
    await read('length',Math.PI * 24,'мм');
    await read('radius',12,'мм');
    if(phone) await close(); else await page.keyboard.press('Escape');
    await panel.waitFor({state:'detached'});
    assert.equal(await view.getAttribute('data-selection-mode'),'none');
    assert.deepEqual(errors, []);
    console.log('KOMPAS measurements PASS',viewport.width);
  } finally { await page.close(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const browser = await chromium.launch();
  try {
    await checkMeasurements(browser, false);
    await checkMeasurements(browser, true);
  } finally { await browser.close(); }
}
