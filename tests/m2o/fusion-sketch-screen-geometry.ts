import assert from 'node:assert/strict';
import {
  inverseMatrix, legacySnapScale, metricDistance, modelSnapMetric, projectSketchPoint, projectSvgPoint,
  sketchSnapMetric,
} from '../../src/web/fusion/SketchScreenGeometry';
import { resolveLiveLinePointer, resolveLineSnap } from '../../src/web/fusion/LiveLinePointerSnap';
import { resolveDirectToolSnap, resolveSketchSnap } from '../../src/web/fusion/sketchPresentation';
import {
  bindLiveLineInteraction, createLiveLineSnapshot, liveLineInteraction, publishLiveLineInteraction,
} from '../../src/web/fusion/LiveLineInteraction';

const near = (a: number, b: number, t = 1e-9) => assert.ok(Math.abs(a - b) <= t, `${a} != ${b}`);

// A06A metric: CSS delta of the affine (a,b,c,d) on sketch offsets (dx,dy).
const rotated: { a: number; b: number; c: number; d: number; e: number; f: number } = { a: 0, b: 5, c: 1, d: 0, e: 400, f: 300 };
{
  const m = sketchSnapMetric(rotated);
  const d = m.delta([0, 0], [1, 20]);
  near(d.x, -20); near(d.y, 5);
  near(metricDistance(m, [1, 20], [0, 20]), 5, 1e-12);
  near(metricDistance(m, [1, 20], [1, 0]), 20, 1e-12);
  near(metricDistance(modelSnapMetric, [1, 20], [0, 20]), 1);
}
{
  const anis = { a: 5, b: 0, c: 0, d: 1, e: 10, f: 20 };
  const d = sketchSnapMetric(anis).delta([0, 0], [20, 1]);
  near(d.x, 100); near(d.y, -1);
  near(projectSketchPoint(anis, [20, 1]).x, 110);
  near(projectSketchPoint(anis, [20, 1]).y, 19, 1e-12);
  near(projectSvgPoint(anis, 3, 4).x, 25);
  near(projectSvgPoint(anis, 3, 4).y, 24);
}
{
  const parse = (s: string) => s.replace('matrix(', '').replace(')', '').split(' ').map(Number);
  const inv = parse(inverseMatrix(rotated) as string);
  const mul = (u: number[], v: number[]) => [
    u[0] * v[0] + u[2] * v[1], u[1] * v[0] + u[3] * v[1],
    u[0] * v[2] + u[2] * v[3], u[1] * v[2] + u[3] * v[3],
  ];
  const identity = mul([rotated.a, rotated.b, rotated.c, rotated.d], inv);
  for (let i = 0; i < 4; i++) near(identity[i], [1, 0, 0, 1][i], 1e-9);
  const te = parse(inverseMatrix({ a: 0, b: 5, c: 1, d: 0, e: 400, f: 300 }) as string);
  near(te[4], (rotated.c * rotated.f - rotated.e * rotated.d) / (rotated.a * rotated.d - rotated.b * rotated.c), 1e-9);
  near(te[5], (rotated.b * rotated.e - rotated.a * rotated.f) / (rotated.a * rotated.d - rotated.b * rotated.c), 1e-9);
  assert.equal(inverseMatrix({ a: 1, b: 0, c: 0, d: 0, e: 0, f: 0 }), null, 'singular matrix has no inverse');
}
// Line pointer resolver: tiers, EPSILON exclusion, CSS H/V ranking (RED case), fail-closed.
const token = Symbol('a06a-oracle');
bindLiveLineInteraction(token, {
  setPointerContext() { }, focusNumeric() { }, setNumeric() { }, lockNumeric() { return false; },
  unlockNumeric() { }, commitPreview() { return Promise.resolve(false); },
  finishChain() { }, cancelPreview() { }, exitTool() { },
} as never, createLiveLineSnapshot(true, 'sk'));
const setFrom = (point: [number, number]) => publishLiveLineInteraction(token, {
  ...liveLineInteraction.getSnapshot(), from: point, to: point, pointerPoint: point,
});
{
  const model = modelSnapMetric, line = { id: 'l1', type: 'line', data: { from: [10, 0], to: [20, 0] } };
  const entities = [line] as never[];
  setFrom([0, 0]);
  let r = resolveLiveLinePointer([11, 0], entities, model, 12, true);
  assert.equal(r.snap?.kind, 'endpoint');
  assert.deepEqual(r.point, [10, 0], 'closest endpoint wins; origin (11 away) was in tolerance too');
  assert.deepEqual(r.snap?.ref, { entityId: 'l1', point: 'a' });
  r = resolveLiveLinePointer([1, 0.5], [], model, 1, true);
  assert.equal(r.snap, null, 'min travel gate (<=2*tolerance) blocks the in-tolerance H/V correction');
  r = resolveLiveLinePointer([1, 10], [], model, 1, true);
  assert.equal(r.snap?.kind, 'vertical', 'travel beyond 2*tolerance admits the 1-unit vertical correction');
  assert.deepEqual(r.point, [0, 10]);
  setFrom([10, 0]);
  r = resolveLiveLinePointer([11, 0], entities, model, 12, true);
  assert.equal(r.snap?.kind, 'endpoint');
  assert.deepEqual(r.point, [20, 0], 'EPSILON same-point exclusion skips the start endpoint');
  assert.deepEqual(r.snap?.ref, { entityId: 'l1', point: 'b' });
  const l2 = { id: 'l2', type: 'line', data: { from: [5, 0], to: [15, 0] } };
  publishLiveLineInteraction(token, {
    ...liveLineInteraction.getSnapshot(), from: [0, 0], to: [15, 0],
    chainStart: [5, 0], chainSegmentIds: ['a', 'b'], chainStartReference: { entityId: 'l2', point: 'a' },
  });
  r = resolveLiveLinePointer([5, 0], [l2] as never[], model, 12, true);
  assert.equal(r.snap?.kind, 'chain-start', 'chain-start wins the exact-distance tie with an endpoint');
}
{
  setFrom([0, 0]);
  const r = resolveLiveLinePointer([1, 20], [], sketchSnapMetric(rotated), 9, true);
  assert.equal(r.snap?.kind, 'vertical', 'rotated unequal axes: screen-axis choice, not model-axis');
  assert.deepEqual(r.point, [0, 20], 'vertical correction (5 CSS px) wins over horizontal (20 CSS px)');
  const unrotated = { a: 5, b: 0, c: 0, d: 1, e: 400, f: 300 };
  const r2 = resolveLiveLinePointer([20, 1], [], sketchSnapMetric(unrotated), 9, true);
  assert.equal(r2.snap?.kind, 'horizontal');
  assert.deepEqual(r2.point, [20, 0]);
  assert.equal(resolveLiveLinePointer([1, 20], [], modelSnapMetric, 0.5, false).snap, null, 'disabled passes through');
}
const state = (mode: 'legacy' | 'camera') => ({
  entities: [] as never[], step: 5, snapEnabled: true, viewport: { span: 100 }, mode,
  rect: { width: 700, height: 700 },
});
{
  assert.deepEqual(resolveDirectToolSnap([0.5, 0], state('legacy'), null)?.point, [0, 0], 'legacy tolerance span/short-edge*10');
  assert.equal(resolveDirectToolSnap([3, 0], state('legacy'), null), null, 'legacy outside tolerance');
  assert.equal(resolveDirectToolSnap([0, 0], state('camera'), null), null, 'camera without live affine fails closed');
  assert.deepEqual(resolveDirectToolSnap([0.5, 0], state('camera'), rotated)?.kind, 'origin', 'camera 10 CSS px snap');
  const anis = { a: 5, b: 0, c: 0, d: 1, e: 0, f: 0 };
  assert.equal(resolveDirectToolSnap([1.2, 0], state('camera'), anis)?.kind, 'origin', '5x axis: 1.2 model = 6 CSS px <= 10 snaps');
  assert.equal(resolveDirectToolSnap([2.2, 0], state('camera'), anis), null, '5x axis: 2.2 model = 11 CSS px > 10 does not snap');
  const noSnap = { ...state('camera'), snapEnabled: false };
  assert.equal(resolveDirectToolSnap([0, 0], noSnap, rotated), null, 'snap disabled');
  const grid = resolveSketchSnap([7.5, 7.5], [], 1, 10, true, sketchSnapMetric({ a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 }));
  assert.deepEqual(grid?.point, [8, 8], 'grid quantizes in model units, tolerance in CSS px');
}
{
  setFrom([0, 0]);
  const r = resolveLineSnap([1, 20], state('camera'), rotated);
  assert.equal(r.snap?.kind, 'vertical', 'Line 9 CSS px routing on the live affine');
  assert.deepEqual(r.point, [0, 20]);
  assert.equal(resolveLineSnap([1, 20], state('camera'), null).snap, null, 'Line fails closed without affine');
  assert.deepEqual(resolveLineSnap([3, 30], state('legacy'), null), { point: [3, 30], snap: null }, 'legacy passthrough beyond model tolerance');
  const legacy = resolveLineSnap([0.5, 30], state('legacy'), null);
  assert.equal(legacy.snap?.kind, 'vertical', 'legacy H/V keeps model tolerance span/short-edge*9');
  assert.deepEqual(legacy.point, [0, 30]);
  near(legacySnapScale(state('legacy')), 100 / 700);
  near(legacySnapScale({ ...state('legacy'), rect: null }), 100 / 700, 1e-12, 'missing rect keeps the 700 fallback');
}
console.log('A06A screen geometry: metric/projection/inverse/snap routing PASS');
