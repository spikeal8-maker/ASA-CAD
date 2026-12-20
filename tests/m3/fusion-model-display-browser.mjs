import assert from 'node:assert/strict';
import { activateFusionCircle, assertNoPageErrors, createFusionPart, createFusionXYSketch, launchFusionBrowser, newFusionPage } from './FusionBrowserHarness.mjs';
import { finishSketch, openExtrude, waitReady } from './fusion-solid-flow-support.mjs';
import { waitSolvedOverlay } from './M3BrowserHarness.mjs';

const home = process.env.ASA_CAD_SHELL_URL ?? 'http://127.0.0.1:18190/';
let browser, page, errors = [];
const vp = () => page.locator('[data-testid="cad-viewport"]');
const cv = () => vp().locator('canvas');
const lum = ([r, g, b]) => Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const mul = (m, v) => [0, 1, 2, 3].map(i => m[i] * v[0] + m[4 + i] * v[1] + m[8 + i] * v[2] + m[12 + i] * v[3]);
function project(s, p) {
  const c = mul(s.projectionMatrix, mul(s.viewMatrix, [...p, 1]));
  return [s.rect.left + (c[0] / c[3] + 1) * s.rect.width / 2, s.rect.top + (1 - c[1] / c[3]) * s.rect.height / 2];
}
const snapshot = () => page.evaluate(() => JSON.parse(document.querySelector('[data-testid="cad-viewport"] canvas').dataset.cameraSnapshot ?? 'null'));
const camPos = () => vp().evaluate(n => (n.dataset.cameraPosition ?? '').split(',').map(Number));
const raf = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
function check(name, pass, detail) { assert.ok(pass, `${name}: ${JSON.stringify(detail)}`); }
async function sample(buffer, probes) {
  return page.evaluate(async ({ b64, probes }) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0);
    const px = ctx.getImageData(0, 0, c.width, c.height).data;
    return probes.map(p => {
      const r = p.r ?? 3; let s = [0, 0, 0], n = 0, min = 765;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const x = Math.round(p.at[0] + dx), y = Math.round(p.at[1] + dy), i = (y * c.width + x) * 4;
        const v = [px[i], px[i + 1], px[i + 2]], l = 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
        if (p.min) min = Math.min(min, l); else { for (let k = 0; k < 3; k++) s[k] += v[k]; n++; }
      }
      return p.min ? Math.round(min) : s.map(v => Math.round(v / n));
    });
  }, { b64: buffer.toString('base64'), probes });
}
async function buildSolid() {
  await page.goto(home, { waitUntil: 'networkidle' });
  await createFusionPart(page, 'Model display'); await createFusionXYSketch(page); await activateFusionCircle(page);
  const point = await page.locator('[data-testid="cad-sketch-interaction"][data-tool="circle"]').evaluate(svg => {
    const ctm = svg.ownerDocument.querySelector('[data-sketch-layer="grid"] > g')?.getScreenCTM();
    if (!ctm) throw new Error('Missing Sketch CTM');
    const p = new DOMPoint(20, -10).matrixTransform(ctm); return [p.x, p.y];
  });
  await page.mouse.click(...point);
  const circle = page.locator('.live-parameters[data-command="sketch.circle"]');
  await circle.getByLabel(/^Диаметр(?:, мм)?$/, { exact: true }).fill('40');
  await page.keyboard.press('Enter'); await circle.waitFor({ state: 'detached' });
  await waitSolvedOverlay(page, 1, 'Circle');
  await finishSketch(page);
  const panel = await openExtrude(page);
  await panel.getByRole('spinbutton', { name: 'Расстояние', exact: true }).fill('20');
  await panel.locator('.live-commit').click();
  await waitReady(page, 1);
  await page.getByRole('button', { name: 'Показать всё', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('[data-testid="cad-viewport"]')?.dataset.viewName === 'fit');
  await raf();
}

try {
  browser = await launchFusionBrowser(); ({ page, errors } = await newFusionPage(browser));
  assert.deepEqual(await page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]), [1920, 1080, 1]);
  await buildSolid();
  const box = await cv().boundingBox();
  assert.ok(box && box.width > 500 && box.height > 300, 'canvas');
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const drag = async (dx, dy) => {
    const rev = await vp().getAttribute('data-view-change-count');
    await page.mouse.move(cx, cy); await page.mouse.down({ button: 'right' });
    await page.mouse.move(cx + dx, cy + dy, { steps: 12 }); await page.mouse.up({ button: 'right' });
    await page.waitForFunction(c => Number(document.querySelector('[data-testid="cad-viewport"]')?.getAttribute('data-view-change-count')) > c, rev, { timeout: 10_000 });
    await raf();
  };
  await drag(-160, 110); await drag(80, -150);
  const s = await snapshot(), pos = await camPos();
  assert.ok(s && s.actualProjection === 'orthographic', 'camera snapshot');
  assert.ok(pos.length === 3 && pos.every(Number.isFinite), 'camera position');
  const az = Math.atan2(pos[1] - 10, pos[0] - 20);
  const topAt = project(s, [20, 10, 20]);
  const sideAt = [-0.85, 0, 0.85].map(d => project(s, [20 + 20 * Math.cos(az + d), 10 + 20 * Math.sin(az + d), 10]));
  const rimAt = project(s, [20 + 20 * Math.cos(az), 10 + 20 * Math.sin(az), 20]);
  const iso = await page.screenshot();
  const [top, bg, ...rest] = await sample(iso, [{ at: topAt }, { at: [420, 220], r: 10 }, ...sideAt.map(at => ({ at })), { min: true, at: rimAt, r: 4 }]);
  const sides = rest.slice(0, 3), edgeMin = rest[3], sideLums = sides.map(lum), topLum = lum(top), chroma = top[2] - top[0];
  check('readable steel body', topLum >= 145 && topLum <= 238 && chroma >= 8 && chroma <= 45, [top, topLum, chroma]);
  check('graded shading', Math.max(...sideLums) - Math.min(...sideLums) >= 12, sideLums);
  check('no near-black', Math.min(...sideLums, topLum) >= 85, [sideLums, topLum]);
  check('no blowout', Math.max(...sideLums, topLum) <= 242, [sideLums, topLum]);
  check('visible edges', topLum - edgeMin >= 25, [edgeMin, topLum, topLum - edgeMin]);
  check('clean grid', lum(bg) >= 238, [bg, lum(bg)]);

  await page.mouse.move(topAt[0], topAt[1]); await page.waitForTimeout(200);
  const [hoverTop] = await sample(await page.screenshot(), [{ at: topAt }]);
  check('hover', dist(hoverTop, top) >= 25 && hoverTop[2] - hoverTop[0] > chroma + 10, [top, hoverTop]);

  const app = page.locator('.cad-app');
  const revision = await vp().getAttribute('data-runtime-revision');
  await page.mouse.click(topAt[0], topAt[1]);
  await page.locator('.cad-app[data-selected-body-id]:not([data-selected-body-id=""])').waitFor();
  const bodyId = await vp().getAttribute('data-selected-body-id');
  assert.ok(bodyId && bodyId === await app.getAttribute('data-selected-body-id'), 'shared bodyId');
  assert.equal(await vp().getAttribute('data-runtime-revision'), revision, 'no recompute');
  await page.waitForTimeout(200);
  const [selTop] = await sample(await page.screenshot(), [{ at: topAt }]);
  check('selection', dist(selTop, hoverTop) >= 25 && selTop[2] - selTop[0] > hoverTop[2] - hoverTop[0] + 15 && lum(selTop) >= 70 && lum(selTop) <= 238, [hoverTop, selTop, lum(selTop)]);

  const create = page.locator('.live-top [data-command-id="part.sketch.create"]');
  assert.equal(await app.getAttribute('data-selected-kind'), 'face');
  await create.click();
  await page.locator('.live-workarea[data-workspace="sketch"]').waitFor();
  await page.locator('.cad-app[data-sketch-count="2"][data-stable-reference-count="1"]').waitFor();
  assert.equal(await page.locator('.live-parameters[data-command="part.sketch.create"]').count(), 0);
  await finishSketch(page);

  await page.mouse.click(420,220);
  await page.locator('.cad-app[data-selected-body-id=""]').waitFor();
  await create.click();
  const mode = value => vp().and(page.locator('[data-selection-mode="'+value+'"]')).waitFor();
  await mode('face');
  await page.keyboard.press('Escape');
  await mode('none');
  assertNoPageErrors(errors, 'Fusion model display');
  console.log('Fusion model display PASS');
} finally {
  await browser?.close().catch(() => {});
}
