import {verifySideProjection} from './side-projection.mjs';
import assert from 'node:assert/strict';
import { createFusionPart, saveFusionDocument } from '../m3/FusionBrowserHarness.mjs';
import {
  home, makeXYRectangleSketch, openExtrude, commitPanel, waitReady, clickWorld,
  near, finishSketch, openCutFromExtrude, measure,
} from '../m3/fusion-solid-flow-support.mjs';

export async function checkSideCut(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const path = name => 'artifacts/launcher-browser/side-cut-' + name + '.png';
  const shot = name => page.screenshot({path:path(name)});
  const homeView = async () => {
    await page.locator('.live-viewcube .cube-home').click();
    await page.waitForFunction(() => {
      const camera = document.querySelector('[data-testid="cad-viewport"]')?.dataset.cameraPosition;
      return camera && Number(camera.split(',')[0]) > 30;
    });
  };
  try {
    await page.goto(home, { waitUntil: 'networkidle', timeout: 45000 });
    const id = await createFusionPart(page, 'Отверстие на торце');
    const save = async () => (await saveFusionDocument(page, id)).document;
    await makeXYRectangleSketch(page, 60, 40);
    const extrusion = await openExtrude(page);
    await extrusion.getByRole('spinbutton', { name: 'Расстояние', exact: true }).fill('10');
    await commitPanel(page, extrusion);
    await waitReady(page, 1);

    const sideSketch = async z => {
      await homeView();
      await clickWorld(page, [30, 0, 5]);
      const contextual = z > 0;
      await page.locator(contextual ? '[data-surface-action="part.sketch.create"]'
        : '.live-top [data-command-id="part.sketch.create"]').click();
      await page.locator('.live-workarea[data-workspace="sketch"]').waitFor();
      assert.equal(await page.locator('.live-create-sketch-hint').count(), 0);
      assert.equal(await page.locator('.cad-app').getAttribute('data-sketch-count'), contextual ? '3' : '2');
      assert.equal(await page.locator('.cad-app').getAttribute('data-stable-reference-count'), contextual ? '2' : '1');
      await page.locator('.live-sketch-ribbon [data-native-command="CircleCenterRadius"][data-command-id="sketch.circle"]').click();
      const circle = page.locator('.live-parameters[data-command="sketch.circle"]');
      await circle.waitFor();
      await page.locator('[data-testid="cad-sketch-interaction"][data-tool="circle"]').waitFor();
      // Local Y on the +X support is world Z. SVG screen Y is inverted.
      const center = await page.locator('[data-sketch-layer="grid"] > g').evaluate((node, z) => {
        const p = new DOMPoint(0, -z).matrixTransform(node.getScreenCTM());
        return [p.x, p.y];
      }, z);
      await page.mouse.click(...center);
      await circle.getByLabel(/^Диаметр/).fill('4');
      await page.keyboard.press('Enter');
      await circle.waitFor({ state: 'detached' });
      await verifySideProjection(page,z,path(z>0?'sketch':'miss'));
      await finishSketch(page);
      const doc = await save();
      const sketch = doc.sketches.at(-1);
      const face = doc.stableReferences.find(ref => ref.id === sketch.support).locator;
      near(face.centroid[0], 30, 'support X');
      assert.deepEqual(face.axis, [1, 0, 0]);
      assert.deepEqual(sketch.entities[0].data.center, [0, z]);
      return doc;
    };
    const miss = await sideSketch(-5);
    const empty = await openCutFromExtrude(page);
    await empty.locator('.live-commit').click();
    await page.locator('.cad-app[data-feature-count="1"][data-recompute-status="clean"]').waitFor();
    await page.getByText(/не попадает на материал детали/).first().waitFor();
    await shot('rejected');
    await empty.getByRole('button', { name: 'Отмена', exact: true }).click();
    assert.deepEqual(await save(), miss);
    assert.ok(await page.locator('.live-quickbuttons [data-command-id="system.redo"]').isDisabled());

    const before = await sideSketch(5);
    await commitPanel(page, await openCutFromExtrude(page));
    await waitReady(page, 2);
    await homeView();
    await shot('through');
    await page.locator('.live-quickbuttons [data-command-id="system.undo"]').click();
    await waitReady(page, 1);
    assert.equal(await page.locator('.cad-app').getAttribute('data-sketch-count'), '3');
    await page.locator('.live-quickbuttons [data-command-id="system.redo"]').click();
    await waitReady(page, 2);
    const final = await save();
    assert.deepEqual(final.sketches, before.sketches);
    assert.deepEqual(final.stableReferences, before.stableReferences);
    assert.equal(final.features.at(-1).parameters.sketchId, before.sketches.at(-1).id);
    const result = measure(final, 'side-cut');
    near(result.volume, 24000 - 240 * Math.PI, 'side volume', .001);
    assert.equal(result.cylinders.length, 1);
    near(result.cylinders[0].radius, 2, 'radius');
    near(Math.abs(result.cylinders[0].axis[0]), 1, 'side cut axis');
    near(result.cylinders[0].centroid[2], 5, 'bore Z');
    assert.deepEqual(errors, []);
    console.log('Fusion side selection, miss rollback and valid through cut PASS', result.volume);
  } catch (error) {
    await shot('error');
    console.log(errors, (await page.locator('body').innerText()).slice(-420));
    throw error;
  } finally {
    await page.close();
  }
}
