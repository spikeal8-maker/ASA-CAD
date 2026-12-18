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

  const layout = await page.evaluate(() => {
    const rect = selector => {
      const node = document.querySelector(selector);
      if (!node) return null;
      const r = node.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    };
    return {
      canvas: rect('[data-testid="cad-viewport"] canvas'),
      tree: rect('.live-tree'), cube: rect('.live-viewcube'), nav: rect('.live-navigation'),
    };
  });
  const box = layout.canvas, tree = layout.tree, cube = layout.cube, nav = layout.nav;
  assert.ok(box && box.w > 500 && box.h > 300, 'canvas');
  assert.ok(tree && cube && nav, 'Fusion overlays');
  const R = Math.round, right = box.x + box.w, bottom = box.y + box.h;
  // Outer probes sit ~195-247mm from the origin on the 250mm half-span, where
  // the pre-fix radial fade fell to ~0.57-0.0; overlay rects keep them clear.
  const probes = [
    { name: 'center', x: R(box.x + box.w * .44 - 50), y: R(box.y + box.h * .48 - 50), w: 100, h: 100 },
    { name: 'outerLeft', x: R(box.x + 20), y: R(box.y + box.h / 2 - 70), w: 100, h: 140 },
    { name: 'outerRight', x: R(right - 120), y: R(box.y + box.h / 2 - 70), w: 100, h: 140 },
    { name: 'topOuterLeft', x: R(tree.x + tree.w + 12), y: R(box.y + 15), w: 160, h: 50 },
    { name: 'topOuterRight', x: R(cube.x - 270), y: R(box.y + 15), w: 200, h: 60 },
    { name: 'bottomOuterLeft', x: R(tree.x + tree.w + 12), y: R(bottom - 75), w: 150, h: 65 },
    { name: 'bottomOuterRight', x: R(box.x + box.w * .80), y: R(bottom - 103), w: 180, h: 85 },
  ];
  const scan = {
    x0: R(Math.max(box.x + 12, tree.x + tree.w + 12)), y0: R(box.y + 12),
    x1: R(cube.x - 12), y1: R(nav.y - 10),
  };
  const shot = await page.screenshot();
  const metrics = await page.evaluate(async ({ b64, probes, scan }) => {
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
    for (let y = scan.y0; y < scan.y1; y++) for (let x = scan.x0; x < scan.x1; x++) {
      const [r, g, b] = at(x, y);
      if (r - g >= 20 && r - b >= 15 && r > 160) red++;
      if (b - r >= 20 && b - g >= 15 && b > 140) blue++;
      if (g - r >= 20 && g - b >= 10 && g > 120) green++;
    }
    return { grid, red, blue, green };
  }, { b64: shot.toString('base64'), probes, scan });

  const center = metrics.grid.find(r => r.name === 'center');
  for (const r of metrics.grid) {
    const probe = probes.find(p => p.name === r.name);
    assert.ok(r.count >= Math.round(probe.w * probe.h * .8), `${r.name}: neutral grid sample area ${r.count}`);
    // Reference Fusion layout grid: a sparse 10 mm / 50 mm two-level neutral
    // gray grid on the white field (measured sample-1: p01 224-239, p05 239-245,
    // median 255). Lines must stay visible without turning into a dense wash.
    assert.ok(r.p01 >= 220 && r.p01 <= 242, `${r.name}: grid line luminance ${r.p01}`);
    assert.ok(r.p05 >= 235 && r.p05 <= 250, `${r.name}: grid line body luminance ${r.p05}`);
    assert.ok(r.median >= 248 && r.median <= 255, `${r.name}: white grid field median ${r.median}`);
    // Constant opacity to the outer extent: no radial fade center -> edge.
    assert.ok(r.p01 <= center.p01 + 4, `${r.name}: outer grid faded (${r.p01} vs center ${center.p01})`);
    assert.ok(r.p05 <= center.p05 + 3, `${r.name}: outer grid lighter (${r.p05} vs center ${center.p05})`);
    assert.ok(r.median <= center.median + 2, `${r.name}: outer field washed out (${r.median} vs center ${center.median})`);
  }
  assert.ok(metrics.red >= 300, `red X axis pixels ${metrics.red}`);
  assert.ok(metrics.blue >= 300, `blue-violet second axis pixels ${metrics.blue}`);
  assert.equal(metrics.green, 0, `no green ground axis pixels (${metrics.green})`);
  assertNoPageErrors(errors, 'Fusion grid uniformity');
  console.log('Fusion grid uniformity PASS ' + JSON.stringify(metrics));
} finally {
  await browser?.close().catch(() => {});
}
