import assert from 'node:assert/strict';
import { assertNoPageErrors, createFusionPart, launchFusionBrowser, newFusionPage } from './FusionBrowserHarness.mjs';

// Fusion reference ground grid: neutral gray major/minor lines at constant
// opacity across the whole extent (no radial fade/vignette/ring), red X axis
// and blue-violet second axis.
const home = new URL(process.env.ASA_CAD_SHELL_URL ?? 'http://127.0.0.1:8090/').href;
let browser, page, errors = [];

try {
  browser = await launchFusionBrowser();
  ({ page, errors } = await newFusionPage(browser));
  assert.deepEqual(await page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]), [1920, 1080, 1]);
  await page.goto(home, { waitUntil: 'networkidle' });
  await createFusionPart(page, 'Grid uniformity');
  await page.locator('.live-workarea[data-grid-visible="on"]').waitFor();
  await page.mouse.move(4, 4);
  await page.locator('.live-toast').waitFor({ state: 'detached', timeout: 8000 });
  await page.waitForTimeout(300);

  const box = await page.locator('[data-testid="cad-viewport"] canvas').boundingBox();
  assert.ok(box && box.width > 500 && box.height > 300, 'canvas');
  const regions = {
    center: [.44, .48], midLeft: [.24, .50], midRight: [.72, .50],
    topLeft: [.24, .12], topRight: [.78, .12], bottomLeft: [.24, .88],
    bottomEdge: [.67, .90], rightEdge: [.94, .68],
  };
  const probes = Object.entries(regions).map(([name, [cx, cy]]) => ({
    name, x: Math.round(box.x + box.width * cx - 50), y: Math.round(box.y + box.height * cy - 50), w: 100, h: 100,
  }));
  const shot = await page.screenshot();
  const metrics = await page.evaluate(async ({ b64, probes }) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0);
    const px = ctx.getImageData(0, 0, c.width, c.height).data;
    const at = (x, y) => { const i = (y * c.width + x) * 4; return [px[i], px[i + 1], px[i + 2]]; };
    const grid = probes.map(p => {
      const lum = [];
      for (let y = p.y; y < p.y + p.h; y++) for (let x = p.x; x < p.x + p.w; x++) {
        const [r, g, b] = at(x, y);
        if (Math.max(r, g, b) - Math.min(r, g, b) > 4) continue;
        lum.push(0.2126 * r + 0.7152 * g + 0.0722 * b);
      }
      lum.sort((a, b) => a - b);
      const q = f => Math.round(lum[Math.floor((lum.length - 1) * f)]);
      return { name: p.name, count: lum.length, p01: q(.01), p05: q(.05), median: q(.5) };
    });
    let red = 0, blue = 0, green = 0;
    for (let y = 140; y < 950; y++) for (let x = 380; x < 1740; x++) {
      const [r, g, b] = at(x, y);
      if (r - g >= 20 && r - b >= 15 && r > 160) red++;
      if (b - r >= 20 && b - g >= 15 && b > 140) blue++;
      if (g - r >= 20 && g - b >= 10 && g > 120) green++;
    }
    return { grid, red, blue, green };
  }, { b64: shot.toString('base64'), probes });

  const center = metrics.grid.find(r => r.name === 'center');
  for (const r of metrics.grid) {
    assert.ok(r.count >= 9000, `${r.name}: neutral grid sample area ${r.count}`);
    // Subtle neutral gray lines remain visible on the white canvas.
    assert.ok(r.p01 >= 195 && r.p01 <= 230, `${r.name}: grid line luminance ${r.p01}`);
    assert.ok(r.median >= 242 && r.median <= 252, `${r.name}: grid field median ${r.median}`);
    // Constant opacity to the outer extent: no radial fade center -> edge.
    assert.ok(r.p01 <= center.p01 + 4, `${r.name}: edge grid faded (${r.p01} vs center ${center.p01})`);
    assert.ok(r.p05 <= center.p05 + 3, `${r.name}: edge grid lighter (${r.p05} vs center ${center.p05})`);
    assert.ok(r.median <= center.median + 2, `${r.name}: edge field washed out (${r.median} vs center ${center.median})`);
  }
  assert.ok(metrics.red >= 300, `red X axis pixels ${metrics.red}`);
  assert.ok(metrics.blue >= 300, `blue-violet second axis pixels ${metrics.blue}`);
  assert.equal(metrics.green, 0, `no green ground axis pixels (${metrics.green})`);
  assertNoPageErrors(errors, 'Fusion grid uniformity');
  console.log('Fusion grid uniformity PASS ' + JSON.stringify(metrics));
} finally {
  await browser?.close().catch(() => {});
}
