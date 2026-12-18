import assert from 'node:assert/strict';
import { clickFusionPlane } from './FusionBrowserHarness.mjs';

// FUS/SCENE01 shared browser helpers: real camera oracles, sketch creation,
// projected geometry checks and the live navigation pass. Every check reads the
// one shared CadViewport/driver state (host attributes or published snapshot).

const STAGE = '[data-testid="part-model-stage"]';
const SOLID = '.live-workarea[data-workspace="solid"]';
const FINISH = '[data-palette-command="sketch.finish"]';
const SKP = '.live-parameters[data-command="part.sketch.create"]';
const CIRC = '.live-parameters[data-command="sketch.circle"]';
const VIEWPORT = '[data-testid="cad-viewport"]';
const basis = {
  XY: [[0, 0, 0], [1, 0, 0], [0, 1, 0]],
  XZ: [[0, 0, 0], [1, 0, 0], [0, 0, 1]],
  YZ: [[0, 0, 0], [0, 1, 0], [0, 0, 1]],
};

export const near = (actual, expected, tolerance, label = 'value') =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: expected ${expected}, got ${actual}`);

export async function cam(page) {
  return page.evaluate(() => {
    const host = document.querySelector('[data-testid="cad-viewport"]');
    const c = host?.querySelector('canvas') ?? null;
    const d = host?.dataset ?? {};
    const p = v => (v ? v.split(',').map(Number) : null);
    return {
      canvas: c !== null,
      vis: c ? getComputedStyle(c).visibility : '',
      raw: c ? JSON.parse(c.dataset.cameraSnapshot ?? 'null') : null,
      planes: d.referencePlanes ?? '',
      position: p(d.cameraPosition),
      target: p(d.cameraTarget),
      up: p(d.cameraUp),
      zoom: c ? c.dataset.cameraZoom ?? '' : '',
      plane: document.querySelector('[data-testid="part-model-stage"]')?.dataset.sketchSupport ?? '',
    };
  });
}

export const ok = st => !!(st.raw && st.raw.actualProjection === 'orthographic' && st.raw.revision >= 1
  && [st.raw.viewMatrix, st.raw.projectionMatrix, st.raw.inverseViewMatrix, st.raw.inverseProjectionMatrix]
    .every(m => Array.isArray(m) && m.length === 16 && m.every(Number.isFinite)));

export async function aligned(page) {
  await page.waitForFunction(
    () => (document.querySelector('[data-testid="part-model-stage"]')?.dataset.camera ?? '').endsWith(':aligned'),
    { timeout: 20_000 },
  );
  return cam(page);
}

// FUS/SCENE01 v2: read-only stages never adopt the edit frame, so their
// presentation is ready but gated — wait for a real ready camera instead.
export async function camReady(page) {
  await page.waitForFunction(
    () => (document.querySelector('[data-testid="part-model-stage"]')?.dataset.camera ?? '').startsWith('ready:'),
    { timeout: 20_000 },
  );
  return cam(page);
}

export function project(st, pts) {
  const b = basis[st.plane] ?? basis.XY, s = st.raw, rc = s.rect;
  const mul = (m, v) => [0, 1, 2, 3].map(i => m[i] * v[0] + m[4 + i] * v[1] + m[8 + i] * v[2] + m[12 + i] * v[3]);
  return pts.map(([x, y]) => {
    const p = [
      b[0][0] + b[1][0] * x + b[2][0] * y,
      b[0][1] + b[1][1] * x + b[2][1] * y,
      b[0][2] + b[1][2] * x + b[2][2] * y,
      1,
    ];
    const c = mul(s.projectionMatrix, mul(s.viewMatrix, p));
    return [rc.left + (c[0] / c[3] + 1) * rc.width / 2, rc.top + (1 - c[1] / c[3]) * rc.height / 2];
  });
}

export async function makeSketch(page, plane) {
  await page.locator('.live-top [data-command-id="part.sketch.create"]').click();
  await page.locator(SKP).waitFor();
  await clickFusionPlane(page, plane);
  await page.locator(`${STAGE}[data-sketch-support="${plane}"]`).waitFor();
  return aligned(page);
}

export async function addCircle(page) {
  await page.locator('.live-sketch-ribbon [data-native-command="CircleCenterRadius"][data-command-id="sketch.circle"]').click();
  await page.locator(CIRC).waitFor();
  await page.locator('[data-testid="cad-sketch-interaction"][data-tool="circle"]').waitFor();
  const pt = await page.evaluate(() => {
    const p = new DOMPoint(20, -10).matrixTransform(
      document.querySelector('[data-sketch-layer="grid"]').firstElementChild.getScreenCTM(),
    );
    return [p.x, p.y];
  });
  await page.mouse.click(pt[0], pt[1]);
  await page.locator(CIRC).getByLabel(/Диаметр/).fill('40');
  await page.keyboard.press('Enter');
}

export async function finish(page) {
  await page.locator(FINISH).click();
  await page.locator(SOLID).waitFor();
}

export async function geomCheck(page, plane) {
  const st = await camReady(page);
  assert.ok(ok(st), `${plane}: read-only stage must publish the real camera snapshot`);
  const [exp] = project(st, [[20, 10]]);
  const got = await page.evaluate(() => {
    const p = new DOMPoint(20, -10).matrixTransform(
      document.querySelector('.cad-sketch-overlay-entity.circle').getScreenCTM(),
    );
    return [p.x, p.y];
  });
  near(Math.hypot(got[0] - exp[0], got[1] - exp[1]), 0, 1, `${plane}: projected circle center`);
}

const finite = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
const differ = (a, b) => JSON.stringify(a) !== JSON.stringify(b);

async function until(page, probe, label) {
  const deadline = Date.now() + 15_000;
  for (;;) {
    if (await probe()) return;
    if (Date.now() > deadline) throw new Error(`${label}: real camera oracle did not change in time`);
    await page.waitForTimeout(120);
  }
}

export async function navigationCheck(page) {
  const box = await page.locator(VIEWPORT).boundingBox();
  const st0 = await cam(page);
  assert.ok(st0.canvas && st0.vis === 'visible', 'read-only stage must keep the real canvas visible');
  assert.ok(box && box.width > 0 && box.height > 0, 'viewport must have a real size');
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const drag = async (dx, dy) => {
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + dx, cy + dy, { steps: 10 });
    await page.mouse.up();
  };
  const btn = label => page.locator(`.live-navigation [aria-label="${label}"]`);
  const allFinite = s => [s.position, s.target, s.up].every(finite);
  assert.ok(allFinite(st0), 'host camera attributes must be real and finite');

  await btn('Орбита').click();
  await drag(140, -70);
  await until(page, async () => { const s = await cam(page); return allFinite(s) && differ(st0.position, s.position); }, 'orbit');

  const afterOrbit = await cam(page);
  await btn('Панорамирование').click();
  await drag(-90, 50);
  await until(page, async () => { const s = await cam(page); return allFinite(s) && differ(afterOrbit.target, s.target); }, 'pan');

  const afterPan = await cam(page);
  await page.mouse.move(cx, cy);
  await page.mouse.wheel(0, -240);
  await until(page, async () => { const s = await cam(page); return allFinite(s) && (s.zoom !== afterPan.zoom || differ(afterPan.position, s.position)); }, 'wheel');

  await btn('Показать всё').click();
  await until(page, async () => {
    const s = await cam(page);
    return allFinite(s) && s.target.every(v => Math.abs(v) < 0.001);
  }, 'fit');
  const afterFit = await cam(page);

  await page.locator('.live-cube-tile[data-cube-direction="1,1,1"]').click();
  await until(page, async () => { const s = await cam(page); return allFinite(s) && differ(afterFit.position, s.position); }, 'cube face');
  const afterCube = await cam(page);

  await btn('Главный вид модели').click();
  await until(page, async () => { const s = await cam(page); return allFinite(s) && differ(afterCube.position, s.position); }, 'home');

  await page.locator('.live-scene').click({ button: 'right' });
  await page.locator('.live-context').waitFor();
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.live-context'));
  const st1 = await cam(page);
  assert.ok(allFinite(st1), 'navigation pass must end on a real finite camera');
}
