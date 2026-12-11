import assert from 'node:assert/strict';
import { assertNoPageErrors, atFusionEditor, createFusionPart, launchFusionBrowser, newFusionPage } from './FusionBrowserHarness.mjs';

// RMB drag must orbit the viewport like the KOMPAS surface; only a plain RMB
// click opens the Fusion marking menu. MMB keeps panning.
const viewport = (page) => page.locator('[data-testid="cad-viewport"]');

async function camera(page) {
  const host = viewport(page);
  return {
    position: await host.getAttribute('data-camera-position'),
    target: await host.getAttribute('data-camera-target'),
    changes: Number(await host.getAttribute('data-view-change-count')),
  };
}

async function afterCameraChange(page, previous, label) {
  await page.waitForFunction(
    (count) => Number(document.querySelector('[data-testid="cad-viewport"]')?.getAttribute('data-view-change-count')) > count,
    previous,
    { timeout: 10_000, polling: 50 },
  ).catch(() => { throw new Error(`${label}: camera never changed`); });
}

async function main() {
  const browser = await launchFusionBrowser();
  const { page, errors } = await newFusionPage(browser);
  try {
    const id = await (async () => {
      await page.goto(process.env.ASA_CAD_SHELL_URL ?? 'http://127.0.0.1:8090/', { waitUntil: 'networkidle' });
      return createFusionPart(page, 'RMB orbit');
    })();
    await atFusionEditor(page, id, 0);
    const canvas = page.locator('.live-scene canvas');
    const box = await canvas.boundingBox();
    assert.ok(box && box.width > 200 && box.height > 200, 'Fusion scene canvas must be visible');
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;

    const initial = await camera(page);
    assert.ok(initial.position && initial.target, 'camera pose must be published on the viewport host');

    await page.mouse.move(cx, cy);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(cx + 120, cy + 40, { steps: 8 });
    await page.mouse.up({ button: 'right' });
    await afterCameraChange(page, initial.changes, 'RMB drag orbit');
    const rotated = await camera(page);
    assert.notEqual(rotated.position, initial.position, 'RMB drag must rotate the camera');
    assert.equal(rotated.target, initial.target, 'RMB rotate must keep the orbit target');
    assert.equal(await page.locator('.live-context').count(), 0, 'RMB drag must not open the marking menu');

    await page.mouse.move(cx, cy);
    await page.mouse.down({ button: 'right' });
    await page.mouse.up({ button: 'right' });
    await page.locator('.live-context').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.live-context').waitFor({ state: 'detached' });
    const afterMenu = await camera(page);
    assert.equal(afterMenu.position, rotated.position, 'a plain RMB click must not move the camera');

    await page.mouse.move(cx, cy);
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(cx - 90, cy + 30, { steps: 8 });
    await page.mouse.up({ button: 'middle' });
    await afterCameraChange(page, afterMenu.changes, 'MMB drag pan');
    const panned = await camera(page);
    assert.notEqual(panned.target, afterMenu.target, 'MMB drag must pan the camera target');

    assertNoPageErrors(errors, 'RMB orbit');
    console.log('  ✓ RMB drag orbits without the marking menu; plain RMB click opens it; MMB pans');
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
