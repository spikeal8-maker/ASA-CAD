import assert from 'node:assert/strict';
import {
  CadApplicationImpl,
  PlaneGCSSketchSolverRuntime,
  createEmptyCadDocument,
  parseCadDocument,
  serializeCadDocument,
  type CadDocument,
  type CadPartDocument,
  type CadRuntimeAdapter,
  type CadRuntimeRecomputeResult,
  type CadSketchEntity,
  type CadSketchEntityId,
  type CadSketchId,
} from '../../src';
import { buildSketchOffset, type SketchOffsetResult } from '../../src/application/SketchOffsetGeometry';
import {
  applySketchGrowthCommand,
  getSketchGrowthCommandAvailability,
  isSketchGrowthCommandId,
} from '../../src/application/commands/SketchCommandHandlers';
import { analyzeSketchProfile } from '../../src/application/SketchProfile';
import {
  closeFusionOffset,
  getFusionOffsetStateFor,
  openFusionOffset,
  registerFusionOffsetApplication,
  resetFusionOffsetForDocument,
  setFusionOffsetDistance,
  setFusionOffsetSide,
  syncFusionOffsetContext,
} from '../../src/web/fusion/FusionOffset';
import { commitFusionOffset } from '../../src/web/fusion/FusionOffsetCommit';

class NoopRuntime implements CadRuntimeAdapter {
  async recompute(): Promise<CadRuntimeRecomputeResult> {
    return { ok: true, diagnostics: [], runtimeRevision: 'sketch-offset-test' };
  }
  async captureReference(): Promise<never> { throw new Error('captureReference is not used by offset test'); }
  dispose(): void {}
}

const near = (actual: number, expected: number, tolerance = 1e-6, label = 'value') => {
  assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance, `${label}: expected ${expected}, got ${actual}`);
};
const okBuild = (result: SketchOffsetResult) => {
  assert.equal(result.ok, true, result.ok ? '' : result.message);
  if (!result.ok) throw new Error(result.message);
  return result.geometry;
};
const failBuild = (source: CadSketchEntity, distance: number, side?: Parameters<typeof buildSketchOffset>[2]) => {
  const result = buildSketchOffset(source, distance, side);
  assert.equal(result.ok, false);
  if (result.ok) throw new Error('expected offset rejection');
  return result;
};

// Pure geometry: line normal, circle/arc concentric radius, metadata and validation.
const line: CadSketchEntity = {
  id: 'entity_line' as CadSketchEntityId,
  type: 'line',
  data: { from: [0, 0], to: [10, 0], construction: true, role: 'rectangle-edge-0' },
};
const lineLeft = okBuild(buildSketchOffset(line, 2));
assert.equal(lineLeft.type, 'line');
if (lineLeft.type !== 'line') throw new Error('Expected line');
assert.deepEqual(lineLeft.data.from, [0, 2]);
assert.deepEqual(lineLeft.data.to, [10, 2]);
assert.equal(lineLeft.data.construction, true);
assert.equal(lineLeft.data.role, undefined, 'offset line must not inherit rectangle-edge role metadata');
const lineRight = okBuild(buildSketchOffset(line, 2, 'right'));
if (lineRight.type !== 'line') throw new Error('Expected line');
assert.deepEqual(lineRight.data.from, [0, -2]);
assert.deepEqual(lineRight.data.to, [10, -2]);
const diagonal: CadSketchEntity = {
  id: 'entity_diag' as CadSketchEntityId, type: 'line', data: { from: [2, 3], to: [5, 7] },
};
const diagonalLeft = okBuild(buildSketchOffset(diagonal, 5));
if (diagonalLeft.type !== 'line') throw new Error('Expected line');
near(diagonalLeft.data.from[0], -2, 1e-9, 'diag from x');
near(diagonalLeft.data.from[1], 6, 1e-9, 'diag from y');
near(diagonalLeft.data.to[0], 1, 1e-9, 'diag to x');
near(diagonalLeft.data.to[1], 10, 1e-9, 'diag to y');
assert.equal(failBuild(line, 0).code, 'DISTANCE');
assert.equal(failBuild(line, -3).code, 'DISTANCE');
assert.equal(failBuild(line, Number.NaN).code, 'DISTANCE');
assert.equal(failBuild(line, Number.POSITIVE_INFINITY).code, 'DISTANCE');
assert.equal(failBuild(line, 2, 'inside').code, 'SIDE');
assert.equal(failBuild({ id: 'entity_zero' as CadSketchEntityId, type: 'line', data: { from: [2, 2], to: [2, 2] } }, 1).code, 'DEGENERATE');

const circle: CadSketchEntity = {
  id: 'entity_circle' as CadSketchEntityId, type: 'circle', data: { center: [4, 5], diameter: 10 },
};
const circleOutside = okBuild(buildSketchOffset(circle, 2.5));
if (circleOutside.type !== 'circle') throw new Error('Expected circle');
assert.deepEqual(circleOutside.data.center, [4, 5]);
near(circleOutside.data.diameter, 15, 1e-12, 'circle outside diameter');
const circleInside = okBuild(buildSketchOffset(circle, 2.5, 'inside'));
if (circleInside.type !== 'circle') throw new Error('Expected circle');
near(circleInside.data.diameter, 5, 1e-12, 'circle inside diameter');
assert.equal(failBuild(circle, 5, 'inside').code, 'COLLAPSE');
assert.equal(failBuild(circle, 6, 'inside').code, 'COLLAPSE');
assert.equal(failBuild(circle, 2, 'left').code, 'SIDE');
assert.equal(failBuild({ ...circle, data: { center: [0, 0], diameter: Number.MAX_VALUE } }, 1e308, 'outside').code, 'NONFINITE');

const arc: CadSketchEntity = {
  id: 'entity_arc' as CadSketchEntityId, type: 'arc',
  data: { center: [1, 2], radius: 8, startAngle: 0.2, endAngle: 1.7 },
};
const arcOutside = okBuild(buildSketchOffset(arc, 2));
if (arcOutside.type !== 'arc') throw new Error('Expected arc');
assert.deepEqual(arcOutside.data, { center: [1, 2], radius: 10, startAngle: 0.2, endAngle: 1.7 });
const arcInside = okBuild(buildSketchOffset(arc, 3, 'inside'));
if (arcInside.type !== 'arc') throw new Error('Expected arc');
assert.deepEqual(arcInside.data, { center: [1, 2], radius: 5, startAngle: 0.2, endAngle: 1.7 });
assert.equal(failBuild(arc, 8, 'inside').code, 'COLLAPSE');
assert.equal(failBuild(arc, 2, 'right').code, 'SIDE');
const unsupported = { id: 'entity_x' as CadSketchEntityId, type: 'ellipse', data: {} } as unknown as CadSketchEntity;
assert.equal(failBuild(unsupported, 1).code, 'TYPE');

// Core typed command: exact geometry/IDs, atomic validation rollback, one undo frame, persistence.
const initial = createEmptyCadDocument('part', { title: 'Offset core test' });
const app = new CadApplicationImpl(initial, new NoopRuntime());
const part = () => app.getDocument() as Readonly<CadPartDocument>;
assert.equal(isSketchGrowthCommandId('sketch.offset'), true);
assert.equal(getSketchGrowthCommandAvailability(initial, 'sketch.offset').enabled, false);
const sketchId = (await app.execute({ id: 'sketch.create', payload: { support: 'XY' } })).createdIds?.[0] as CadSketchId;
assert.equal(getSketchGrowthCommandAvailability(part(), 'sketch.offset').enabled, true);
const lineId = (await app.execute({ id: 'sketch.line', payload: { sketchId, from: [-20, 0], to: [20, 0] } })).createdIds?.[0] as CadSketchEntityId;
const circleId = (await app.execute({ id: 'sketch.circle', payload: { sketchId, center: [4, 5], diameter: 20 } })).createdIds?.[0] as CadSketchEntityId;
const arcId = (await app.execute({ id: 'sketch.arc', payload: { sketchId, center: [30, 0], start: [40, 0], end: [30, 10] } })).createdIds?.[0] as CadSketchEntityId;
const beforeInvalid = serializeCadDocument(part());
for (const [label, payload, pattern] of [
  ['zero distance', { sketchId, entityId: lineId, distance: 0 }, /positive finite/],
  ['negative distance', { sketchId, entityId: lineId, distance: -2 }, /positive finite/],
  ['NaN distance', { sketchId, entityId: lineId, distance: Number.NaN }, /positive finite/],
  ['infinity distance', { sketchId, entityId: lineId, distance: Number.POSITIVE_INFINITY }, /positive finite/],
  ['unknown sketch', { sketchId: 'sketch_missing' as CadSketchId, entityId: lineId, distance: 2 }, /Unknown sketch/],
  ['unknown entity', { sketchId, entityId: 'entity_missing' as CadSketchEntityId, distance: 2 }, /Unknown sketch entity/],
  ['line wrong side', { sketchId, entityId: lineId, distance: 2, side: 'inside' }, /left or right/],
  ['circle wrong side', { sketchId, entityId: circleId, distance: 2, side: 'left' }, /inside or outside/],
  ['circle collapse', { sketchId, entityId: circleId, distance: 10, side: 'inside' }, /radius positive/],
  ['arc collapse', { sketchId, entityId: arcId, distance: 10, side: 'inside' }, /radius positive/],
] as const) {
  const result = await app.execute({ id: 'sketch.offset', payload: payload as never });
  assert.equal(result.ok, false, `${label} must be rejected`);
  assert.match(result.error?.message ?? '', pattern, label);
  assert.equal(serializeCadDocument(part()), beforeInvalid, `${label} must roll back atomically`);
}

// Direct handler callers stay self-atomic before the entity push.
const direct = createEmptyCadDocument('part', { title: 'Direct offset' }) as CadPartDocument;
const directSketchId = applySketchGrowthCommand(direct, { id: 'sketch.create', payload: { support: 'XY' } }).createdIds?.[0] as CadSketchId;
const directCircleId = applySketchGrowthCommand(direct, { id: 'sketch.circle', payload: { sketchId: directSketchId, center: [0, 0], diameter: 10 } }).createdIds?.[0] as CadSketchEntityId;
const directBefore = serializeCadDocument(direct);
assert.throws(() => applySketchGrowthCommand(direct, { id: 'sketch.offset', payload: { sketchId: directSketchId, entityId: directCircleId, distance: 5, side: 'inside' } }), /radius positive/);
assert.equal(serializeCadDocument(direct), directBefore, 'direct handler rejection leaves the part untouched');

const lineResult = await app.execute({ id: 'sketch.offset', payload: { sketchId, entityId: lineId, distance: 5, side: 'left' } });
assert.equal(lineResult.ok, true, lineResult.error?.message);
const offsetLineId = lineResult.createdIds?.[0] as CadSketchEntityId;
assert.ok(offsetLineId && offsetLineId.startsWith('entity_') && offsetLineId !== lineId);
const afterLine = serializeCadDocument(part());
const offsetLine = part().sketches[0].entities.find(entity => entity.id === offsetLineId);
assert.ok(offsetLine && offsetLine.type === 'line');
if (!offsetLine || offsetLine.type !== 'line') throw new Error('Expected offset line');
assert.deepEqual(offsetLine.data.from, [-20, 5]);
assert.deepEqual(offsetLine.data.to, [20, 5]);
assert.deepEqual(part().sketches[0].entities.find(entity => entity.id === lineId)?.data, { from: [-20, 0], to: [20, 0] });
const roundTrip = parseCadDocument(afterLine) as CadPartDocument;
assert.deepEqual(roundTrip.sketches[0].entities.find(entity => entity.id === offsetLineId), offsetLine);
assert.equal((await app.undo()).ok, true);
assert.equal(serializeCadDocument(part()), beforeInvalid, 'one undo frame removes only the offset entity');
assert.equal((await app.redo()).ok, true);
assert.equal(serializeCadDocument(part()), afterLine, 'one redo frame restores the exact offset entity and ID');

const circleOutsideResult = await app.execute({ id: 'sketch.offset', payload: { sketchId, entityId: circleId, distance: 5, side: 'outside' } });
assert.equal(circleOutsideResult.ok, true, circleOutsideResult.error?.message);
const circleOutsideId = circleOutsideResult.createdIds?.[0] as CadSketchEntityId;
const offsetCircle = part().sketches[0].entities.find(entity => entity.id === circleOutsideId);
assert.ok(offsetCircle && offsetCircle.type === 'circle');
if (!offsetCircle || offsetCircle.type !== 'circle') throw new Error('Expected offset circle');
assert.deepEqual(offsetCircle.data.center, [4, 5]);
near(offsetCircle.data.diameter, 30, 1e-12, 'circle outside saved diameter');
const circleInsideResult = await app.execute({ id: 'sketch.offset', payload: { sketchId, entityId: circleId, distance: 5, side: 'inside' } });
assert.equal(circleInsideResult.ok, true, circleInsideResult.error?.message);
const circleInsideId = circleInsideResult.createdIds?.[0] as CadSketchEntityId;
const offsetInside = part().sketches[0].entities.find(entity => entity.id === circleInsideId);
assert.ok(offsetInside && offsetInside.type === 'circle');
if (!offsetInside || offsetInside.type !== 'circle') throw new Error('Expected offset circle');
near(offsetInside.data.diameter, 10, 1e-12, 'circle inside saved diameter');

const arcOutsideResult = await app.execute({ id: 'sketch.offset', payload: { sketchId, entityId: arcId, distance: 5, side: 'outside' } });
assert.equal(arcOutsideResult.ok, true, arcOutsideResult.error?.message);
const arcOutsideId = arcOutsideResult.createdIds?.[0] as CadSketchEntityId;
const offsetArc = part().sketches[0].entities.find(entity => entity.id === arcOutsideId);
assert.ok(offsetArc && offsetArc.type === 'arc');
if (!offsetArc || offsetArc.type !== 'arc') throw new Error('Expected offset arc');
near(offsetArc.data.radius, 15, 1e-12, 'arc outside saved radius');
assert.deepEqual(offsetArc.data.center, [30, 0]);
near(offsetArc.data.startAngle, 0, 1e-12, 'arc start angle');
near(offsetArc.data.endAngle, Math.PI / 2, 1e-12, 'arc end angle');
const arcInsideResult = await app.execute({ id: 'sketch.offset', payload: { sketchId, entityId: arcId, distance: 4, side: 'inside' } });
assert.equal(arcInsideResult.ok, true, arcInsideResult.error?.message);
const offsetArcInside = part().sketches[0].entities.find(entity => entity.id === arcInsideResult.createdIds?.[0]);
assert.ok(offsetArcInside && offsetArcInside.type === 'arc');
if (!offsetArcInside || offsetArcInside.type !== 'arc') throw new Error('Expected offset arc');
near(offsetArcInside.data.radius, 6, 1e-12, 'arc inside saved radius');

// Shared profile and PlaneGCS solver accept the offset geometry.
const profilePart = createEmptyCadDocument('part', { title: 'Offset profile' }) as CadPartDocument;
const profileSketchId = applySketchGrowthCommand(profilePart, { id: 'sketch.create', payload: { support: 'XY' } }).createdIds?.[0] as CadSketchId;
const profileCircleId = applySketchGrowthCommand(profilePart, { id: 'sketch.circle', payload: { sketchId: profileSketchId, center: [0, 0], diameter: 20 } }).createdIds?.[0] as CadSketchEntityId;
const profileOffset = applySketchGrowthCommand(profilePart, { id: 'sketch.offset', payload: { sketchId: profileSketchId, entityId: profileCircleId, distance: 5, side: 'outside' } });
assert.equal(profileOffset.ok, true);
const analysis = analyzeSketchProfile(profilePart.sketches[0]);
assert.equal(analysis.ok, true);
if (!analysis.ok) throw new Error(analysis.reason);
assert.ok(analysis.profile.outer.circle);
near(analysis.profile.outer.circle!.radius, 15, 1e-12, 'profile outer radius');
assert.equal(analysis.profile.holes.length, 1);
near(analysis.profile.holes[0].circle!.radius, 10, 1e-12, 'profile hole radius');
near(analysis.profile.area, Math.PI * (15 * 15 - 10 * 10), 1e-6, 'profile annulus area');

const solver = new PlaneGCSSketchSolverRuntime();
await solver.init();
const solved = solver.solve(profilePart, profileSketchId);
assert.equal(solved.ok, true, solved.diagnostics.map(item => item.message).join('; '));
assert.equal(solved.converged, true);
const solvedOffset = solved.entities.find(entity => entity.id === profileOffset.createdIds?.[0]);
assert.ok(solvedOffset && solvedOffset.type === 'circle');
if (solvedOffset && solvedOffset.type === 'circle') near(solvedOffset.data.diameter, 30, 1e-6, 'solved offset circle diameter');

// UI session store + one-command commit lifecycle (no DOM, real CadApplication).
const sessionDoc = createEmptyCadDocument('part', { title: 'Offset session' });
const sessionApp = new CadApplicationImpl(sessionDoc, new NoopRuntime());
const release = registerFusionOffsetApplication(sessionApp);
const sessionSketchId = (await sessionApp.execute({ id: 'sketch.create', payload: { support: 'XY' } })).createdIds?.[0] as CadSketchId;
const sessionLineId = (await sessionApp.execute({ id: 'sketch.line', payload: { sketchId: sessionSketchId, from: [0, 0], to: [10, 0] } })).createdIds?.[0] as CadSketchEntityId;
const sessionCircleId = (await sessionApp.execute({ id: 'sketch.circle', payload: { sketchId: sessionSketchId, center: [0, 0], diameter: 8 } })).createdIds?.[0] as CadSketchEntityId;
assert.equal(openFusionOffset(sessionSketchId, 'entity_missing' as CadSketchEntityId), false);
assert.equal(openFusionOffset(sessionSketchId, sessionLineId), true);
let state = getFusionOffsetStateFor(sessionApp.getDocument());
assert.equal(state.open, true);
assert.equal(state.entityType, 'line');
assert.equal(state.side, 'left');
assert.equal(state.preview?.type, 'line');
if (state.preview?.type === 'line') assert.deepEqual(state.preview.data.from, [0, 5]);
setFusionOffsetDistance(sessionApp.getDocument(), 2.5);
state = getFusionOffsetStateFor(sessionApp.getDocument());
if (state.preview?.type === 'line') assert.deepEqual(state.preview.data.from, [0, 2.5]);
setFusionOffsetSide(sessionApp.getDocument(), 'right');
state = getFusionOffsetStateFor(sessionApp.getDocument());
if (state.preview?.type === 'line') assert.deepEqual(state.preview.data.from, [0, -2.5]);
setFusionOffsetDistance(sessionApp.getDocument(), Number.NaN);
state = getFusionOffsetStateFor(sessionApp.getDocument());
assert.match(state.error ?? '', /Расстояние/);
assert.equal(state.preview, null);
setFusionOffsetDistance(sessionApp.getDocument(), 5);
syncFusionOffsetContext(sessionApp.getDocument(), {
  workspace: 'solid', activeSketchId: sessionSketchId, selectedEntityId: sessionLineId, activeCommand: null,
});
assert.equal(getFusionOffsetStateFor(sessionApp.getDocument()).open, false, 'leaving sketch workspace closes the tool');
assert.equal(openFusionOffset(sessionSketchId, sessionLineId), true);
syncFusionOffsetContext(sessionApp.getDocument(), {
  workspace: 'sketch', activeSketchId: sessionSketchId, selectedEntityId: sessionCircleId, activeCommand: null,
});
state = getFusionOffsetStateFor(sessionApp.getDocument());
assert.equal(state.entityId, sessionCircleId, 'new valid selection refreshes the source');
assert.equal(state.entityType, 'circle');
assert.equal(state.side, 'outside');
assert.equal(state.preview?.type, 'circle');
setFusionOffsetSide(sessionApp.getDocument(), 'inside');
setFusionOffsetDistance(sessionApp.getDocument(), 8);
state = getFusionOffsetStateFor(sessionApp.getDocument());
assert.match(state.error ?? '', /Радиус/);
assert.equal(state.preview, null);
setFusionOffsetDistance(sessionApp.getDocument(), 2);
state = getFusionOffsetStateFor(sessionApp.getDocument());
assert.equal(state.error, null);
syncFusionOffsetContext(sessionApp.getDocument(), {
  workspace: 'sketch', activeSketchId: sessionSketchId, selectedEntityId: sessionCircleId, activeCommand: 'sketch.line',
});
assert.equal(getFusionOffsetStateFor(sessionApp.getDocument()).open, false, 'another active command closes the tool');
const beforeCommit = serializeCadDocument(sessionApp.getDocument());
assert.equal(openFusionOffset(sessionSketchId, sessionLineId), true);
await commitFusionOffset(sessionApp.getDocument());
state = getFusionOffsetStateFor(sessionApp.getDocument());
assert.equal(state.open, false, 'successful commit exits the offset tool');
const afterCommit = serializeCadDocument(sessionApp.getDocument());
assert.notEqual(afterCommit, beforeCommit);
const committedPart = sessionApp.getDocument() as CadPartDocument;
assert.equal(committedPart.sketches[0].entities.length, 3);
const committedOffset = committedPart.sketches[0].entities[2];
assert.ok(committedOffset?.type === 'line');
if (committedOffset?.type === 'line') assert.deepEqual(committedOffset.data.from, [0, 5]);
assert.equal((await sessionApp.undo()).ok, true);
assert.equal(serializeCadDocument(sessionApp.getDocument()), beforeCommit, 'committed offset is a single undo frame');
assert.equal(openFusionOffset(sessionSketchId, sessionLineId), true);
const replacement = createEmptyCadDocument('part', { title: 'Offset replacement' });
await sessionApp.replaceDocument(replacement);
assert.equal(getFusionOffsetStateFor(sessionApp.getDocument()).open, false, 'document replacement resets offset state');
resetFusionOffsetForDocument(sessionApp.getDocument());
assert.equal(getFusionOffsetStateFor(sessionApp.getDocument()).open, false);
closeFusionOffset(sessionApp.getDocument());
release();

// Direct geometry helper placement check: no UI/DOM dependency in core geometry.
const coreGeometry = buildSketchOffset(line, 1);
assert.equal(coreGeometry.ok, true);
assert.equal((createEmptyCadDocument('part') as CadDocument).kind, 'part');

solver.dispose();
sessionApp.dispose();
app.dispose();
console.log('ASA-CAD Sketch Offset PASS (line/circle/arc geometry, validation, atomic rollback, undo/redo, profile/solver, session/commit)');
