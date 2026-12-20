import assert from 'node:assert/strict';
import { createFusionPart, clickFusionPlane, saveFusionDocument } from '../m3/FusionBrowserHarness.mjs';
import { rectangle } from '../m3/FusionMeasureHarness.mjs';
import { home, makeXYRectangleSketch, finishSketch, openExtrude, commitPanel, projectWorld } from '../m3/fusion-solid-flow-support.mjs';

// Project from the real camera. The Fusion stage can have a custom projection.
async function pick(page, phone, mode, world) {
  const canvas = page.getByTestId('cad-viewport').locator('canvas');
  const position = mode === 'kompas' ? (await projectWorld(page, world)).position
    : await canvas.evaluate((node, point) => {
      const { projectionMatrix, viewMatrix, rect } = JSON.parse(node.dataset.cameraSnapshot);
      const mul = (m, v) => [0, 1, 2, 3].map(i => m[i]*v[0]+m[4+i]*v[1]+m[8+i]*v[2]+m[12+i]*v[3]);
      const p = mul(projectionMatrix, mul(viewMatrix, [...point, 1]));
      return { x: (1 + p[0]/p[3])*rect.width/2, y: (1 - p[1]/p[3])*rect.height/2 };
    }, world);
  if (phone) await canvas.tap({ position });
  else await canvas.click({ position });
}

export async function checkOccludedProfile(browser, phone) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, hasTouch: phone, isMobile: phone });
  page.setDefaultTimeout(20000);
  try {
    await page.goto(home, { waitUntil: 'networkidle', timeout: 60000 });
    const id = await createFusionPart(page, 'Грань перед эскизом');
    const outer = await makeXYRectangleSketch(page, 88, 64);
    await page.locator('.live-top [data-command-id="part.sketch.create"]').click();
    await clickFusionPlane(page, 'XY');
    const inner = await page.locator('.cad-app[data-sketch-count="2"]').getAttribute('data-active-sketch-id');
    await rectangle(page, 56, 38);
    await finishSketch(page);
    const panel = await openExtrude(page);
    await panel.getByRole('combobox', { name: 'Эскиз', exact: true }).selectOption(inner);
    await panel.getByLabel('Расстояние', { exact: true }).fill('21');
    await commitPanel(page, panel);
    const ready = page.locator('.cad-app[data-recompute-status="clean"] [data-bounds="-28,-19,0,28,19,21"] canvas');
    await ready.waitFor();
    await saveFusionDocument(page, id);
    if (phone) await page.setViewportSize({ width: 390, height: 844 });
    await page.reload({ waitUntil: 'networkidle', timeout: 60000 });

    const hit = locator => phone ? locator.tap() : locator.click();
    const editor = page.locator('.part-editor-select');
    const centre = [0, 0, 21], behind = [-20, 32, 0];
    for (const [mode, targets] of [['fusion', [centre, behind]], ['kompas', [centre, behind]], ['fusion', [centre]]]) {
      if (await editor.inputValue() !== mode) await editor.selectOption(mode);
      await ready.waitFor();
      const sketch = '[data-finished-sketch="' + outer + '"]';
      await page.locator(sketch + '[d]').waitFor();
      // The exposed front border is selectable. Both the fill and the rear stroke
      // underneath the top face must yield to the nearer solid.
      for (const target of targets) {
        await pick(page, phone, mode, [0, -32, 0]);
        await page.locator(sketch + '[data-active="true"]').waitFor();
        await pick(page, phone, mode, target);
        const face = page.locator('.cad-app[data-selected-kind="face"]');
        const [x, y, z] = (await face.getAttribute('data-selected-point')).split(',').map(Number);
        assert.ok(Math.abs(z - 21) < 1e-4, mode + ' missed the top face over ' + target + ', z=' + z);
        if (target === centre) assert.ok(Math.hypot(x, y) < 1, mode + ' missed the centre');
        await page.locator(sketch + '[data-active="false"]').waitFor();
      }
      if (mode === 'kompas') {
        // Wireframe belongs to KOMPAS. Returning to shaded Fusion must restore depth picking.
        await hit(page.locator('[data-qdrop="display"]'));
        await hit(page.locator('.k-mi[aria-label="Каркас"]'));
      }
    }
  } finally {
    await page.close();
  }
}
