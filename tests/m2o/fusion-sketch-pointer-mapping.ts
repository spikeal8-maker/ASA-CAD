import assert from 'node:assert/strict';
import { captureSnapshot, type CameraSnapshot } from '../../src/web/fusion/LiveCameraSnapshot';
import { createSketchCameraMapping } from '../../src/web/fusion/SketchCameraMapping';
import { sketchInverseReady, sketchPointerPoint } from '../../src/web/fusion/SketchPointerMapping';
import { resolveSketchWorkplaneProjection } from '../../src/web/viewport/SketchWorkplaneProjection';

type V3 = readonly [number, number, number];
const norm = (a: V3): V3 => a.map(c => c / Math.hypot(...a)) as V3;
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
type Plane = 'XY' | 'XZ' | 'YZ';
const world = (plane: Plane, p: readonly [number, number]): V3 =>
  plane === 'XY' ? [p[0], p[1], 0] : plane === 'XZ' ? [p[0], 0, p[1]] : [0, p[0], p[1]];
const mul = (m: readonly number[], v: readonly number[]) =>
  [0, 1, 2, 3].map(i => m[i] * v[0] + m[4 + i] * v[1] + m[8 + i] * v[2] + m[12 + i] * v[3]);
// Independent forward oracle: world -> view -> projection -> CSS rect. Never the A04 inverse.
const client = (s: CameraSnapshot, w: V3): [number, number] => {
  const c = mul(s.projectionMatrix, mul(s.viewMatrix, [w[0], w[1], w[2], 1]));
  return [s.rect.left + (c[0] / c[3] + 1) * s.rect.width / 2, s.rect.top + (1 - c[1] / c[3]) * s.rect.height / 2];
};
// Production capture: camera on `eye` looking at origin, Z-up world, CSS-offset rect, DPR 2.
function cam(eye: V3, up: V3, h = 37.5): CameraSnapshot {
  const z = norm(eye), x = norm(cross(up, z)), y = cross(z, x);
  const M = [x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, eye[0], eye[1], eye[2], 1];
  const a = 4 / 3, n = 1, f = 100, d = f - n;
  const P = [1 / (a * h), 0, 0, 0, 0, 1 / h, 0, 0, 0, 0, -2 / d, 0, 0, 0, -(f + n) / d, 1];
  const rect = { left: 80, top: 40, width: 800, height: 600 };
  const s = captureSnapshot(
    { isOrthographicCamera: true, isPerspectiveCamera: false, matrixWorld: { elements: M }, projectionMatrix: { elements: P } },
    { getBoundingClientRect: () => rect }, 2,
  );
  if (!s) throw new Error('synthetic capture failed');
  return { ...s, revision: 7 };
}
const wp = (plane: Plane) => {
  const w = resolveSketchWorkplaneProjection(plane);
  if (w.kind !== 'origin-plane') throw new Error(plane);
  return w;
};
const readyOrNull = (r: ReturnType<typeof createSketchCameraMapping>) => (r.ready ? r : null);
const near = (r: [number, number] | null, p: readonly [number, number], msg: string) => {
  assert.ok(r !== null && Math.abs(r[0] - p[0]) <= 1e-6 && Math.abs(r[1] - p[1]) <= 1e-6, msg);
};

// Normal views: all three origin planes, shared inverse must reproduce the oracle point.
for (const plane of ['XY', 'XZ', 'YZ'] as const) {
  const w = wp(plane);
  const s = cam([w.normal[0] * 10, w.normal[1] * 10, w.normal[2] * 10], w.v);
  const m = readyOrNull(createSketchCameraMapping(s, w));
  for (const p of [[20, 10], [-15, 25]] as const) {
    const [cx, cy] = client(s, world(plane, p));
    near(sketchPointerPoint(m, s, cx, cy), p, `${plane} normal-view inverse`);
    assert.ok(sketchInverseReady(m, s, w.normal), `${plane} inverse-ready`);
  }
}

// Tilted + rescaled XY: inverse stays exact; gate stays open (not edge-on).
const wXY = wp('XY');
const sT = cam([30, -25, 20], [0, 1, 0], 25);
const mT = readyOrNull(createSketchCameraMapping(sT, wXY));
for (const p of [[30, -19], [8, 6]] as const) {
  const [cx, cy] = client(sT, world('XY', p));
  near(sketchPointerPoint(mT, sT, cx, cy), p, 'tilted+scaled inverse');
  assert.ok(sketchInverseReady(mT, sT, wXY.normal), 'tilted inverse-ready');
}

// Tilted + rescaled XZ/YZ: the shared inverse stays exact on every origin plane.
for (const [pl, eye, up] of [['XZ', [25, 18, -30], [0, 0, 1]], ['YZ', [-20, 30, 25], [1, 0, 0]]] as Array<[Plane, V3, V3]>) {
  const w = wp(pl);
  const s = cam(eye, up, 25);
  const m = readyOrNull(createSketchCameraMapping(s, w));
  for (const p of [[10, 5], [-8, 6]] as const) {
    const [cx, cy] = client(s, world(pl, p));
    near(sketchPointerPoint(m, s, cx, cy), p, `${pl} tilted+scaled inverse`);
    assert.ok(sketchInverseReady(m, s, w.normal), `${pl} tilted inverse-ready`);
  }
}

// Probe geometry (camera world normal +X, Z-up): YZ aligned/invertible, XZ edge-on.
const sE = cam([10, 0, 0], [0, 0, 1]);
const wYZ = wp('YZ'), wXZ = wp('XZ');
const mYZ = readyOrNull(createSketchCameraMapping(sE, wYZ));
const mXZ = readyOrNull(createSketchCameraMapping(sE, wXZ));
assert.ok(mYZ !== null, 'YZ inverse available');
assert.ok(sketchInverseReady(mYZ, sE, wYZ.normal), 'YZ aligned -> ready');
{
  const [cx, cy] = client(sE, world('YZ', [20, 10]));
  near(sketchPointerPoint(mYZ, sE, cx, cy), [20, 10], 'YZ aligned inverse');
}
assert.ok(!sketchInverseReady(mXZ, sE, wXZ.normal), 'XZ edge-on -> not ready');
assert.equal(sketchPointerPoint(mXZ, sE, 400, 300), null, 'XZ edge-on inverse null');
// XY is also edge-on for this camera: gate and inverse both reject.
assert.ok(!sketchInverseReady(readyOrNull(createSketchCameraMapping(sE, wXY)), sE, wXY.normal), 'XY edge-on -> not ready');

// Stale revision: gate closed, inverse null, no mutation input possible.
const sStale = { ...sT, revision: 999 };
assert.ok(!sketchInverseReady(mT, sStale, wXY.normal), 'stale revision gate');
assert.equal(sketchPointerPoint(mT, sStale, 400, 300), null, 'stale revision null');

// Invalid input: non-finite and clipped (outside CSS rect) never produce a point.
assert.equal(sketchPointerPoint(mT, sT, NaN, 100), null, 'NaN client X');
assert.equal(sketchPointerPoint(mT, sT, sT.rect.left - 100, 300), null, 'outside-rect clipped');

// Legacy pass-through: without a mapping/snapshot the shared owner fails closed.
assert.equal(sketchPointerPoint(null, sT, 400, 300), null, 'no mapping');
assert.equal(sketchPointerPoint(mT, null, 400, 300), null, 'no snapshot');
assert.ok(!sketchInverseReady(null, null, [0, 0, 1]), 'no mapping gate');

// DPR: the shared inverse works in CSS pixels; DPR 1 vs 2 must agree exactly.
const sD = { ...sT, devicePixelRatio: 1 };
const mD = readyOrNull(createSketchCameraMapping(sD, wXY));
{
  const [cx, cy] = client(sT, world('XY', [8, 6]));
  const a = sketchPointerPoint(mT, sT, cx, cy);
  const b = sketchPointerPoint(mD, sD, cx, cy);
  assert.ok(a !== null && b !== null && Math.abs(a[0] - b[0]) <= 1e-9 && Math.abs(a[1] - b[1]) <= 1e-9, 'DPR CSS invariant');
}
