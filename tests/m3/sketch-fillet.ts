import assert from 'node:assert/strict';
import {
  CadApplicationImpl,
  PlaneGCSSketchSolverRuntime,
  createEmptyCadDocument,
  parseCadDocument,
  serializeCadDocument,
  type CadPartDocument,
  type CadRuntimeAdapter,
  type CadRuntimeRecomputeResult,
  type CadSketchEntity,
  type CadSketchEntityId,
  type CadSketchId,
} from '../../src';
import { buildSketchFillet } from '../../src/application/SketchFilletGeometry';
import { analyzeSketchProfile } from '../../src/application/SketchProfile';
import {
  applySketchGrowthCommand,
  getSketchGrowthCommandAvailability,
  isSketchGrowthCommandId,
} from '../../src/application/commands/SketchCommandHandlers';
import { filletPreviewPatch, FUSION_SKETCH_FILLET_FIXED_REASON } from '../../src/web/fusion/FusionSketchFilletPreview';
import {
  closeFusionSketchFillet,
  getFusionSketchFilletStateFor,
  hasFilletEligibleLines,
  openFusionSketchFillet,
  pickFusionSketchFilletEntity,
  registerFusionSketchFilletApplication,
  resetFusionSketchFilletForDocument,
  setFusionSketchFilletError,
  setFusionSketchFilletRadius,
  subscribeFusionSketchFillet,
  syncFusionSketchFilletContext,
  toggleFusionSketchFillet,
} from '../../src/web/fusion/FusionSketchFillet';
import { commitFusionSketchFillet } from '../../src/web/fusion/FusionSketchFilletCommit';

class NoopRuntime implements CadRuntimeAdapter {
  async recompute(): Promise<CadRuntimeRecomputeResult> {
    return { ok: true, diagnostics: [], runtimeRevision: 'sketch-fillet-test' };
  }
  async captureReference(): Promise<never> { throw new Error('captureReference is not used by fillet test'); }
  dispose(): void {}
}

const near = (actual: number, expected: number, tolerance = 1e-6, label = 'value') => {
  assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance,
    `${label}: expected ${expected}, got ${actual}`);
};
const pointNear = (actual: readonly [number, number], expected: readonly [number, number],
  label = 'point', tolerance = 1e-6) => {
  near(actual[0], expected[0], tolerance, `${label}.x`);
  near(actual[1], expected[1], tolerance, `${label}.y`);
};
const mkLine = (id: string, from: [number, number], to: [number, number],
  extra: Record<string, unknown> = {}): CadSketchEntity => ({
  id: id as CadSketchEntityId, type: 'line', data: { from, to, ...extra },
});
const mkCircle = (id: string): CadSketchEntity => ({
  id: id as CadSketchEntityId, type: 'circle', data: { center: [0, 0], diameter: 10 },
});
const rejectText = (a: CadSketchEntity, b: CadSketchEntity, radius: number, pattern: RegExp) => {
  const result = buildSketchFillet(a, b, radius);
  assert.equal(result.ok, false, `expected rejection ${pattern}`);
  if (!result.ok) assert.match(result.message, pattern);
};
const nearPoint = (a: readonly [number, number], b: readonly [number, number], label: string, tolerance = 1e-6) => {
  near(a[0], b[0], tolerance, `${label}.x`);
  near(a[1], b[1], tolerance, `${label}.y`);
};
const assertTangent = (geometry: {
  arc: { center: [number, number]; radius: number };
  tangentPoints: [[number, number], [number, number]];
  lines: readonly { data: { from: [number, number]; to: [number, number] } }[];
}, lineIndex: number, tangentIndex: number, label: string) => {
  const { center, radius } = geometry.arc;
  const point = geometry.tangentPoints[tangentIndex];
  near(Math.hypot(point[0] - center[0], point[1] - center[1]), radius, 1e-6, `${label} radius`);
  const line = geometry.lines[lineIndex].data;
  const dx = line.to[0] - line.from[0], dy = line.to[1] - line.from[1];
  const length = Math.hypot(dx, dy);
  const dot = ((point[0] - center[0]) * dx + (point[1] - center[1]) * dy) / length;
  near(dot, 0, 1e-6, `${label} tangency dot`);
  const t = Math.max(0, Math.min(1,
    ((point[0] - line.from[0]) * dx + (point[1] - line.from[1]) * dy) / (length * length)));
  near(t, 0, 1e-6, `${label} tangent endpoint`);
};

// Pure geometry: 90 degree corner, trimmed lines, metadata, tangency and arc sweep.
{
  const a = mkLine('entity_a', [0, 0], [20, 0], { role: 'edge-a', construction: false });
  const b = mkLine('entity_b', [0, 0], [0, 20], { role: 'edge-b', construction: true });
  const built = buildSketchFillet(a, b, 5);
  assert.equal(built.ok, true, built.ok ? '' : built.message);
  if (!built.ok) throw new Error(built.message);
  const g = built.geometry;
  pointNear(g.corner, [0, 0], 'corner');
  pointNear(g.center, [5, 5], 'center');
  near(g.arc.radius, 5, 1e-9, 'arc radius');
  near(g.arc.startAngle, Math.PI, 1e-9, 'arc start');
  near(g.arc.endAngle - g.arc.startAngle, Math.PI / 2, 1e-9, 'arc sweep');
  pointNear(g.tangentPoints[0], [5, 0], 'tangent A');
  pointNear(g.tangentPoints[1], [0, 5], 'tangent B');
  pointNear(g.lines[0].data.from, [5, 0], 'trimmed A from');
  pointNear(g.lines[0].data.to, [20, 0], 'trimmed A to');
  assert.equal(g.lines[0].data.role, 'edge-a');
  assert.equal(g.lines[0].data.construction, false);
  assert.deepEqual(g.lines[0].endpointUse, { a: 'drop', b: 'keep' });
  pointNear(g.lines[1].data.from, [0, 5], 'trimmed B from');
  pointNear(g.lines[1].data.to, [0, 20], 'trimmed B to');
  assert.equal(g.lines[1].data.role, 'edge-b');
  assert.equal(g.lines[1].data.construction, true);
  assertTangent(g, 0, 0, 'line A');
  assertTangent(g, 1, 1, 'line B');

  const reversed = buildSketchFillet(a, mkLine('entity_r', [0, 20], [0, 0]), 5);
  assert.equal(reversed.ok, true, reversed.ok ? '' : reversed.message);
  if (reversed.ok) {
    pointNear(reversed.geometry.lines[1].data.from, [0, 20], 'reversed B from');
    pointNear(reversed.geometry.lines[1].data.to, [0, 5], 'reversed B to');
    assert.deepEqual(reversed.geometry.lines[1].endpointUse, { a: 'keep', b: 'drop' });
  }

  // Acute 60 degree corner: cot(30deg) tangent distance and 120 degree arc sweep.
  const angle = Math.PI / 3;
  const acute = buildSketchFillet(
    mkLine('entity_a', [0, 0], [10, 0]),
    mkLine('entity_b', [0, 0], [10 * Math.cos(angle), 10 * Math.sin(angle)]),
    2,
  );
  assert.equal(acute.ok, true, acute.ok ? '' : acute.message);
  if (acute.ok) {
    const g2 = acute.geometry;
    near(g2.arc.radius, 2, 1e-9, 'acute radius');
    near(g2.arc.endAngle - g2.arc.startAngle, Math.PI - angle, 1e-9, 'acute arc sweep');
    near(Math.hypot(g2.center[0], g2.center[1]), 2 / Math.sin(angle / 2), 1e-6, 'acute center distance');
    near(Math.hypot(g2.tangentPoints[0][0], g2.tangentPoints[0][1]),
      2 / Math.tan(angle / 2), 1e-6, 'acute tangent distance');
    assertTangent(g2, 0, 0, 'acute line A');
    assertTangent(g2, 1, 1, 'acute line B');
  }

  // Crossing lines trim each segment on the far side of the intersection.
  const crossing = buildSketchFillet(
    mkLine('entity_a', [-10, 0], [10, 0]),
    mkLine('entity_b', [0, -10], [0, 10]),
    2,
  );
  assert.equal(crossing.ok, true, crossing.ok ? '' : crossing.message);
  if (crossing.ok) {
    pointNear(crossing.geometry.center, [2, 2], 'crossing center');
    pointNear(crossing.geometry.lines[0].data.from, [2, 0], 'crossing A from');
    pointNear(crossing.geometry.lines[0].data.to, [10, 0], 'crossing A to');
    pointNear(crossing.geometry.lines[1].data.from, [0, 2], 'crossing B from');
    pointNear(crossing.geometry.lines[1].data.to, [0, 10], 'crossing B to');
  }
  const asymmetric = buildSketchFillet(
    mkLine('entity_a', [-10, 0], [5, 0]),
    mkLine('entity_b', [0, -10], [0, 15]),
    2,
  );
  assert.equal(asymmetric.ok, true, asymmetric.ok ? '' : asymmetric.message);
  if (asymmetric.ok) {
    pointNear(asymmetric.geometry.center, [-2, 2], 'asymmetric crossing center');
    pointNear(asymmetric.geometry.lines[0].data.from, [-10, 0], 'asymmetric A from');
    pointNear(asymmetric.geometry.lines[0].data.to, [-2, 0], 'asymmetric A to');
    pointNear(asymmetric.geometry.lines[1].data.from, [0, 2], 'asymmetric B from');
    pointNear(asymmetric.geometry.lines[1].data.to, [0, 15], 'asymmetric B to');
  }
}

// Russian validation messages for impossible geometry and radius.
{
  const horizontal = mkLine('entity_a', [0, 0], [10, 0]);
  rejectText(horizontal, mkLine('entity_b', [0, 5], [10, 5]), 2, /Параллельные отрезки/);
  rejectText(horizontal, mkLine('entity_b', [0, 0], [-10, 0]), 2, /Параллельные отрезки/);
  rejectText(horizontal, mkLine('entity_b', [12, 0], [12, 10]), 2, /не соприкасаются/);
  rejectText(horizontal, mkLine('entity_b', [0, 0], [0, 12]), 0, /Радиус скругления/);
  rejectText(horizontal, mkLine('entity_b', [0, 0], [0, 12]), -3, /Радиус скругления/);
  rejectText(horizontal, mkLine('entity_b', [0, 0], [0, 12]), Number.NaN, /Радиус скругления/);
  rejectText(horizontal, mkLine('entity_b', [0, 0], [0, 12]), Infinity, /Радиус скругления/);
  rejectText(horizontal, mkLine('entity_b', [0, 0], [0, 12]), 20, /слишком велик/);
  rejectText(horizontal, mkLine('entity_b', [0, 0], [0, 12]), 12, /слишком велик/);
  rejectText(horizontal, mkCircle('entity_c'), 2, /только два отрезка/);
  rejectText(horizontal, horizontal, 2, /два разных отрезка/);
  rejectText(horizontal, mkLine('entity_b', [2, 2], [2, 2]), 2, /вырожден/);
  rejectText(horizontal, mkLine('entity_b', [0, Number.NaN], [0, 12]), 2, /недопустимые координаты/);
  assert.equal(hasFilletEligibleLines(null), false);
  assert.equal(hasFilletEligibleLines({ entities: [horizontal] }), false);
  assert.equal(hasFilletEligibleLines({ entities: [horizontal, mkCircle('entity_c')] }), false);
}

async function newPartApp(title: string) {
  const app = new CadApplicationImpl(createEmptyCadDocument('part', { title }), new NoopRuntime());
  const part = () => app.getDocument() as CadPartDocument;
  const created = await app.execute({ id: 'sketch.create', payload: { support: 'XY' } });
  assert.equal(created.ok, true, created.error?.message);
  return { app, part, sketchId: created.createdIds?.[0] as CadSketchId };
}
async function addLine(app: CadApplicationImpl, sketchId: CadSketchId,
  from: readonly [number, number], to: readonly [number, number], extra: Record<string, unknown> = {},
): Promise<CadSketchEntityId> {
  const result = await app.execute({
    id: 'sketch.line', payload: { sketchId, from: [...from], to: [...to], ...extra } as never,
  });
  assert.equal(result.ok, true, result.error?.message);
  return result.createdIds?.[0] as CadSketchEntityId;
}
async function addCircle(app: CadApplicationImpl, sketchId: CadSketchId,
  center: readonly [number, number], diameter: number): Promise<CadSketchEntityId> {
  const result = await app.execute({ id: 'sketch.circle', payload: { sketchId, center: [...center], diameter } as never });
  assert.equal(result.ok, true, result.error?.message);
  return result.createdIds?.[0] as CadSketchEntityId;
}
const entityOf = (part: CadPartDocument, id: CadSketchEntityId): CadSketchEntity => {
  const found = part.sketches[0].entities.find((item) => item.id === id);
  assert.ok(found, `entity ${id} must exist`);
  return found;
};
const lineOf = (part: CadPartDocument, id: CadSketchEntityId) => {
  const found = entityOf(part, id);
  assert.equal(found.type, 'line');
  return found.type === 'line' ? found.data : { from: [0, 0] as [number, number], to: [0, 0] as [number, number] };
};

// Command registration, availability, geometry, roundtrip, undo/redo and profile.
assert.equal(isSketchGrowthCommandId('sketch.fillet'), true);
{
  const { app, part, sketchId } = await newPartApp('Fillet command');
  assert.equal(getSketchGrowthCommandAvailability(part(), 'sketch.fillet').enabled, false);
  assert.match(getSketchGrowthCommandAvailability(part(), 'sketch.fillet').reason ?? '', /два отрезка/);
  const a = await addLine(app, sketchId, [0, 0], [20, 0]);
  assert.equal(getSketchGrowthCommandAvailability(part(), 'sketch.fillet').enabled, false);
  const b = await addLine(app, sketchId, [0, 0], [0, 20]);
  assert.equal(getSketchGrowthCommandAvailability(part(), 'sketch.fillet').enabled, true);
  await addLine(app, sketchId, [20, 0], [20, 20]);
  await addLine(app, sketchId, [20, 20], [0, 20]);
  const before = serializeCadDocument(part());
  const result = await app.execute({
    id: 'sketch.fillet', payload: { sketchId, entityIds: [a, b], radius: 5 },
  });
  assert.equal(result.ok, true, result.error?.message);
  assert.equal(result.createdIds?.length, 1);
  const arcId = result.createdIds?.[0] as CadSketchEntityId;
  pointNear(lineOf(part(), a).from, [5, 0], 'command A from');
  pointNear(lineOf(part(), a).to, [20, 0], 'command A to');
  pointNear(lineOf(part(), b).from, [0, 5], 'command B from');
  pointNear(lineOf(part(), b).to, [0, 20], 'command B to');
  const arc = entityOf(part(), arcId);
  assert.equal(arc.type, 'arc');
  if (arc.type === 'arc') {
    pointNear(arc.data.center, [5, 5], 'command arc center');
    near(arc.data.radius, 5, 1e-9, 'command arc radius');
    near(arc.data.endAngle - arc.data.startAngle, Math.PI / 2, 1e-9, 'command arc sweep');
  }
  const profile = analyzeSketchProfile(part().sketches[0]);
  assert.equal(profile.ok, true, profile.ok ? '' : profile.reason);
  if (profile.ok) {
    near(profile.profile.area, 375 + (25 * Math.PI) / 4, 1e-3, 'closed profile area');
    assert.equal(profile.profile.outer.segments.length, 5, 'four lines plus fillet arc');
  }
  const after = serializeCadDocument(part());
  const parsed = parseCadDocument(after) as CadPartDocument;
  assert.deepEqual(parsed.sketches[0].entities, part().sketches[0].entities, 'fillet survives parse roundtrip');
  assert.equal((await app.undo()).ok, true);
  assert.equal(serializeCadDocument(part()), before, 'undo restores exact pre-fillet document');
  assert.equal((await app.redo()).ok, true);
  assert.equal(serializeCadDocument(part()), after, 'redo restores exact fillet and arc ID');
  app.dispose();
}

// Rejections are atomic, keep history/redo stacks intact, and report Russian errors.
{
  const { app, part, sketchId } = await newPartApp('Fillet rejections');
  const a = await addLine(app, sketchId, [0, 0], [20, 0]);
  const parallel = await addLine(app, sketchId, [0, 5], [20, 5]);
  const b = await addLine(app, sketchId, [0, 0], [0, 20]);
  const circle = await addCircle(app, sketchId, [30, 30], 10);
  const redoBase = serializeCadDocument(part());
  // Undo the last line to keep a non-empty redo stack while a rejected pair exists.
  assert.equal((await app.undo()).ok, true);
  const { app: app2, part: part2, sketchId: sketchId2 } = await newPartApp('Fillet redo pollution');
  const pA = await addLine(app2, sketchId2, [0, 0], [20, 0]);
  const pB = await addLine(app2, sketchId2, [0, 5], [20, 5]);
  const afterParallelPair = serializeCadDocument(part2());
  assert.equal((await app2.undo()).ok, true);
  const afterUndo = serializeCadDocument(part2());
  assert.equal((await app2.redo()).ok, true);
  assert.equal(serializeCadDocument(part2()), afterParallelPair);
  assert.equal(getSketchGrowthCommandAvailability(part2(), 'sketch.fillet').enabled, true);
  const rejected = await app2.execute({
    id: 'sketch.fillet', payload: { sketchId: sketchId2, entityIds: [pA, pB], radius: 2 },
  });
  assert.equal(rejected.ok, false);
  assert.match(rejected.error?.message ?? '', /Параллельные отрезки/);
  assert.equal(serializeCadDocument(part2()), afterParallelPair, 'rejected fillet must not mutate document');
  assert.equal(app2.getState().canRedo, false);
  assert.equal((await app2.undo()).ok, true);
  assert.equal(serializeCadDocument(part2()), afterUndo, 'failed fillet must not push an undo frame');
  assert.equal((await app2.redo()).ok, true);
  // Now leave a non-empty redo stack: add another line, undo it, then reject fillet.
  const extra = await addLine(app2, sketchId2, [0, 10], [20, 10]);
  assert.equal((await app2.undo()).ok, true);
  const beforeRedoReject = serializeCadDocument(part2());
  assert.equal(app2.getState().canRedo, true);
  const redoCheck = await app2.execute({
    id: 'sketch.fillet', payload: { sketchId: sketchId2, entityIds: [pA, pB], radius: 2 },
  });
  assert.equal(redoCheck.ok, false);
  assert.equal(serializeCadDocument(part2()), beforeRedoReject);
  assert.equal(app2.getState().canRedo, true, 'failed fillet must not clear redo stack');
  assert.equal((await app2.redo()).ok, true);
  assert.ok(part2().sketches[0].entities.some((item) => item.id === extra), 'redo stack remained usable');
  app2.dispose();

  // Main rejection matrix on a stable document with undo/redo coordinates.
  await app.redo();
  assert.equal(serializeCadDocument(part()), redoBase);
  const before = serializeCadDocument(part());
  const bad = async (payload: Record<string, unknown>, pattern: RegExp) => {
    const result = await app.execute({ id: 'sketch.fillet', payload } as never);
    assert.equal(result.ok, false);
    assert.match(result.error?.message ?? '', pattern);
    assert.equal(serializeCadDocument(part()), before, 'rejected fillet must leave document byte-identical');
  };
  await bad({ sketchId, entityIds: [a, a], radius: 2 }, /два разных отрезка/);
  await bad({ sketchId, entityIds: [a, circle], radius: 2 }, /только два отрезка/);
  await bad({ sketchId, entityIds: [a, parallel], radius: 2 }, /Параллельные отрезки/);
  await bad({ sketchId, entityIds: [a, b], radius: 0 }, /Радиус скругления/);
  await bad({ sketchId, entityIds: [a, b], radius: -1 }, /Радиус скругления/);
  await bad({ sketchId, entityIds: [a, b], radius: Number.NaN }, /Радиус скругления/);
  await bad({ sketchId, entityIds: [a, b], radius: Infinity }, /Радиус скругления/);
  await bad({ sketchId, entityIds: [a, b], radius: 50 }, /слишком велик/);
  await bad({ sketchId, entityIds: [a, 'entity_missing'], radius: 2 }, /Unknown sketch entity|не найден/);
  await bad({ sketchId, entityIds: [a], radius: 2 }, /два отрезка/);
  assert.equal(getSketchGrowthCommandAvailability(part(), 'sketch.fillet').enabled, true);

  // Fixed line fails explicitly without corrupting the document.
  const fixed = await app.execute({
    id: 'constraint.fixed',
    payload: { sketchId, entityId: a, frozenGeometry: { type: 'line', from: [0, 0], to: [20, 0] } },
  });
  assert.equal(fixed.ok, true, fixed.error?.message);
  const beforeFixed = serializeCadDocument(part());
  const fixedResult = await app.execute({
    id: 'sketch.fillet', payload: { sketchId, entityIds: [a, b], radius: 2 },
  });
  assert.equal(fixedResult.ok, false);
  assert.match(fixedResult.error?.message ?? '', /Зафиксированный отрезок|fixed sketch entity/);
  assert.equal(serializeCadDocument(part()), beforeFixed, 'fixed rejection must not corrupt document');
  const preview = filletPreviewPatch(part(), sketchId, a, b, 2);
  assert.equal(preview.preview, null);
  assert.equal(preview.error, FUSION_SKETCH_FILLET_FIXED_REASON);
  assert.equal((await app.undo()).ok, true);
  assert.equal(serializeCadDocument(part()), before, 'undo reverses only the fixed constraint');

  // Direct handler rejection is self-atomic before any geometry mutation.
  const direct = createEmptyCadDocument('part', { title: 'Direct fillet handler' }) as CadPartDocument;
  const directSketch = applySketchGrowthCommand(direct, { id: 'sketch.create', payload: { support: 'XY' } })
    .createdIds?.[0] as CadSketchId;
  const dA = applySketchGrowthCommand(direct,
    { id: 'sketch.line', payload: { sketchId: directSketch, from: [0, 0], to: [10, 0] } }).createdIds?.[0] as CadSketchEntityId;
  const dB = applySketchGrowthCommand(direct,
    { id: 'sketch.line', payload: { sketchId: directSketch, from: [0, 5], to: [10, 5] } }).createdIds?.[0] as CadSketchEntityId;
  const directBefore = serializeCadDocument(direct);
  assert.throws(() => applySketchGrowthCommand(direct, {
    id: 'sketch.fillet', payload: { sketchId: directSketch, entityIds: [dA, dB], radius: 2 },
  }), /Параллельные отрезки/);
  assert.equal(serializeCadDocument(direct), directBefore, 'direct rejected handler leaves document untouched');
  app.dispose();
}

// Constraints and dimensions are preserved/updated with warnings or explicitly diagnosed.
let solver: PlaneGCSSketchSolverRuntime | null = null;
{
  const { app, part, sketchId } = await newPartApp('Fillet constraints and dimensions');
  const a = await addLine(app, sketchId, [0, 0], [20, 0], { orientation: 'horizontal', lengthDimension: 20 });
  const b = await addLine(app, sketchId, [0, 0], [0, 20], { orientation: 'vertical', lengthDimension: 20 });
  assert.equal(part().constraints.length, 2);
  assert.equal(part().dimensions.length, 2);
  const result = await app.execute({
    id: 'sketch.fillet', payload: { sketchId, entityIds: [a, b], radius: 5 },
  });
  assert.equal(result.ok, true, result.error?.message);
  pointNear(lineOf(part(), a).from, [5, 0], 'constrained A from');
  pointNear(lineOf(part(), a).to, [20, 0], 'constrained A to');
  pointNear(lineOf(part(), b).from, [0, 5], 'constrained B from');
  pointNear(lineOf(part(), b).to, [0, 20], 'constrained B to');
  assert.equal(part().constraints.length, 2, 'horizontal/vertical constraints remain compatible');
  assert.equal(part().dimensions.length, 2, 'linear dimensions remain attached');
  for (const dimension of part().dimensions) {
    assert.equal(dimension.type, 'linear');
    near(dimension.value, 15, 1e-6, 'recalculated trimmed length dimension');
  }
  assert.equal((result.warnings ?? []).filter((message) => /пересчитан/.test(message)).length, 2);
  assert.ok(part().sketches[0].constraintIds.length === 2 && part().sketches[0].dimensionIds.length === 2);
  const parsed = parseCadDocument(serializeCadDocument(part())) as CadPartDocument;
  assert.equal(parsed.constraints.length, 2);
  assert.equal(parsed.dimensions.length, 2);
  solver = new PlaneGCSSketchSolverRuntime();
  await solver.init();
  const solved = solver.solve(part(), sketchId);
  assert.equal(solved.ok, true, solved.diagnostics.map((item) => item.message).join('; '));
  assert.equal(solved.converged, true, 'sketch with fillet arcs and updated dimensions solves');
  assert.ok(solved.entities.some((entity) => entity.type === 'arc'), 'solved profile keeps fillet arc');
  app.dispose();
}
{
  const { app, part, sketchId } = await newPartApp('Fillet coincident diagnosis');
  const support = await addLine(app, sketchId, [0, 0], [0, -10]);
  const target = await addLine(app, sketchId, [0, 0], [20, 0], { coincidentFrom: { entityId: support, point: 'a' } });
  const b = await addLine(app, sketchId, [0, 0], [0, 20]);
  const before = serializeCadDocument(part());
  assert.ok(part().constraints.some((item) => item.type === 'coincident'));
  const result = await app.execute({
    id: 'sketch.fillet', payload: { sketchId, entityIds: [target, b], radius: 2 },
  });
  assert.equal(result.ok, true, result.error?.message);
  assert.ok((result.warnings ?? []).some((message) => /Удалено ограничение/.test(message)),
    'incompatible coincident constraint is explicitly diagnosed');
  assert.equal(part().constraints.some((item) => item.type === 'coincident'), false);
  assert.equal(part().sketches[0].constraintIds.some((id) => part().constraints.every((item) => item.id !== id)), false);
  const roundTrip = parseCadDocument(serializeCadDocument(part())) as CadPartDocument;
  assert.equal(roundTrip.sketches[0].entities.length, 4);
  assert.equal((await app.undo()).ok, true);
  assert.equal(serializeCadDocument(part()), before, 'undo restores dropped constraint and original lines');
  app.dispose();
}

// UI session store and one-command commit lifecycle (no DOM, real CadApplication).
{
  const sessionDoc = createEmptyCadDocument('part', { title: 'Fillet session' });
  const sessionApp = new CadApplicationImpl(sessionDoc, new NoopRuntime());
  const release = registerFusionSketchFilletApplication(sessionApp);
  const sketchCreated = await sessionApp.execute({ id: 'sketch.create', payload: { support: 'XY' } });
  const sessionSketchId = sketchCreated.createdIds?.[0] as CadSketchId;
  const part = () => sessionApp.getDocument() as CadPartDocument;
  const emptySketch = part().sketches[0];
  assert.equal(hasFilletEligibleLines(emptySketch), false);
  assert.equal(openFusionSketchFillet(sessionSketchId), false, 'empty sketch cannot open fillet');
  const a = await addLine(sessionApp, sessionSketchId, [0, 0], [20, 0]);
  assert.equal(hasFilletEligibleLines(part().sketches[0]), false);
  const b = await addLine(sessionApp, sessionSketchId, [0, 0], [0, 20]);
  const circle = await addCircle(sessionApp, sessionSketchId, [30, 30], 10);
  assert.equal(hasFilletEligibleLines(part().sketches[0]), true);
  let notifications = 0;
  const unsubscribe = subscribeFusionSketchFillet(() => { notifications++; });
  assert.equal(openFusionSketchFillet('sketch_missing' as CadSketchId), false);
  assert.equal(openFusionSketchFillet(sessionSketchId, a), true);
  let state = getFusionSketchFilletStateFor(part());
  assert.equal(state.open, true);
  assert.equal(state.sketchId, sessionSketchId);
  assert.equal(state.firstEntityId, a);
  assert.equal(state.secondEntityId, null);
  assert.equal(state.radius, 5);
  assert.equal(state.preview, null);
  assert.equal(state.error, null);
  assert.equal(pickFusionSketchFilletEntity(b), true);
  state = getFusionSketchFilletStateFor(part());
  assert.equal(state.firstEntityId, a);
  assert.equal(state.secondEntityId, b);
  assert.ok(state.preview, 'two picked lines produce a live preview');
  if (state.preview) {
    pointNear(state.preview.center, [5, 5], 'session preview center');
    near(state.preview.arc.radius, 5, 1e-9, 'session preview radius');
  }
  setFusionSketchFilletRadius(part(), 2);
  state = getFusionSketchFilletStateFor(part());
  if (state.preview) pointNear(state.preview.center, [2, 2], 'session radius preview center');
  for (const badRadius of [0, -2, Number.NaN, Infinity]) {
    setFusionSketchFilletRadius(part(), badRadius);
    state = getFusionSketchFilletStateFor(part());
    assert.equal(state.preview, null);
    assert.match(state.error ?? '', /Радиус скругления/);
  }
  setFusionSketchFilletRadius(part(), 2);
  state = getFusionSketchFilletStateFor(part());
  assert.equal(state.error, null);
  assert.equal(pickFusionSketchFilletEntity(circle), false);
  assert.match(getFusionSketchFilletStateFor(part()).error ?? '', /только два отрезка/);
  assert.equal(pickFusionSketchFilletEntity(a), true);
  assert.equal(getFusionSketchFilletStateFor(part()).firstEntityId, null, 'picking selected first line clears it');
  assert.equal(pickFusionSketchFilletEntity(a), true);
  assert.equal(pickFusionSketchFilletEntity(b), true);
  setFusionSketchFilletError('Проверочная ошибка');
  state = getFusionSketchFilletStateFor(part());
  assert.equal(state.error, 'Проверочная ошибка');
  assert.equal(state.preview !== null, true);
  assert.equal(filletPreviewPatch(part(), sessionSketchId, a, b, 2).error, null);
  assert.match(filletPreviewPatch(part(), sessionSketchId, a, circle, 2).error ?? '', /только два отрезка/);
  assert.equal(filletPreviewPatch(part(), 'sketch_other' as CadSketchId, a, b, 2).error, 'Эскиз недоступен');
  assert.equal(filletPreviewPatch(createEmptyCadDocument('drawing'), sessionSketchId, a, b, 2).error,
    'Документ не является деталью');
  syncFusionSketchFilletContext(part(), { workspace: 'sketch', activeSketchId: sessionSketchId, activeCommand: null });
  assert.equal(getFusionSketchFilletStateFor(part()).open, true);
  syncFusionSketchFilletContext(part(), { workspace: 'sketch', activeSketchId: sessionSketchId, activeCommand: 'sketch.line' });
  assert.equal(getFusionSketchFilletStateFor(part()).open, false, 'another active command closes fillet');
  toggleFusionSketchFillet(sessionSketchId, a);
  assert.equal(getFusionSketchFilletStateFor(part()).open, true);
  toggleFusionSketchFillet(sessionSketchId);
  assert.equal(getFusionSketchFilletStateFor(part()).open, false, 'toggle closes the open fillet');
  toggleFusionSketchFillet(sessionSketchId, a);
  assert.equal(getFusionSketchFilletStateFor(part()).firstEntityId, a);
  syncFusionSketchFilletContext(part(), { workspace: 'solid', activeSketchId: sessionSketchId, activeCommand: null });
  assert.equal(getFusionSketchFilletStateFor(part()).open, false, 'leaving sketch workspace closes fillet');
  assert.equal(openFusionSketchFillet(sessionSketchId, a), true);
  syncFusionSketchFilletContext(part(), { workspace: 'sketch', activeSketchId: 'sketch_other' as CadSketchId, activeCommand: null });
  assert.equal(getFusionSketchFilletStateFor(part()).open, false, 'different active sketch closes fillet');
  assert.equal(openFusionSketchFillet(sessionSketchId, a), true);
  closeFusionSketchFillet(part());
  assert.equal(getFusionSketchFilletStateFor(part()).open, false);

  // Commit path: rejected without two picked lines, then successful single-frame commit.
  assert.equal(openFusionSketchFillet(sessionSketchId, a), true);
  const beforeNoPreview = serializeCadDocument(part());
  await commitFusionSketchFillet(part());
  assert.equal(serializeCadDocument(part()), beforeNoPreview, 'commit without preview does nothing');
  assert.equal(getFusionSketchFilletStateFor(part()).open, false);
  assert.equal(openFusionSketchFillet(sessionSketchId, a), true);
  assert.equal(pickFusionSketchFilletEntity(b), true);
  setFusionSketchFilletRadius(part(), 2);
  const beforeCommit = serializeCadDocument(part());
  await commitFusionSketchFillet(part());
  state = getFusionSketchFilletStateFor(part());
  assert.equal(state.open, false, 'successful commit exits the fillet tool');
  const afterCommit = serializeCadDocument(part());
  assert.notEqual(afterCommit, beforeCommit);
  const committed = part().sketches[0];
  assert.equal(committed.entities.length, 4, 'two lines, circle and one fillet arc');
  const arc = committed.entities.find((entity) => entity.type === 'arc');
  assert.ok(arc, 'fillet arc persisted');
  if (arc && arc.type === 'arc') {
    pointNear(arc.data.center, [2, 2], 'committed arc center');
    near(arc.data.radius, 2, 1e-9, 'committed arc radius');
  }
  assert.equal((await sessionApp.undo()).ok, true);
  assert.equal(serializeCadDocument(part()), beforeCommit, 'committed fillet is a single undo frame');
  assert.equal((await sessionApp.redo()).ok, true);
  assert.equal(serializeCadDocument(part()), afterCommit, 'redo restores committed fillet geometry');

  // Reset paths.
  assert.equal(openFusionSketchFillet(sessionSketchId, a), true);
  resetFusionSketchFilletForDocument(part());
  assert.equal(getFusionSketchFilletStateFor(part()).open, false);
  assert.equal(openFusionSketchFillet(sessionSketchId, a), true);
  const replacement = createEmptyCadDocument('part', { title: 'Fillet replacement' });
  await sessionApp.replaceDocument(replacement);
  assert.equal(getFusionSketchFilletStateFor(sessionApp.getDocument()).open, false,
    'document replacement resets fillet state');
  assert.ok(notifications > 0);
  unsubscribe();
  release();
  assert.equal(getFusionSketchFilletStateFor(sessionApp.getDocument()).open, false);
  sessionApp.dispose();
}

// Commit API returns and preserves warning notices for recalculated dependencies.
{
  const { app, part, sketchId } = await newPartApp('Fillet commit warnings');
  const a = await addLine(app, sketchId, [0, 0], [20, 0], { orientation: 'horizontal', lengthDimension: 20 });
  const b = await addLine(app, sketchId, [0, 0], [0, 20], { orientation: 'vertical', lengthDimension: 20 });
  const release = registerFusionSketchFilletApplication(app);
  try {
    assert.equal(openFusionSketchFillet(sketchId, a), true);
    assert.equal(pickFusionSketchFilletEntity(b), true);
    setFusionSketchFilletRadius(part(), 5);
    const result = await commitFusionSketchFillet(part());
    assert.equal(result?.ok, true, result?.error?.message);
    const warnings = result?.warnings ?? [];
    assert.equal(warnings.filter((message) => /пересчитан/.test(message)).length, 2);
    const state = getFusionSketchFilletStateFor(part());
    assert.equal(state.open, false, 'warnings commit still exits the fillet tool');
    assert.equal(state.notice, `Скругление выполнено · ${warnings.join(' · ')}`,
      'session notice preserves every commit warning');
  } finally {
    release();
    app.dispose();
  }
}

solver?.dispose();
console.log('ASA-CAD Sketch Fillet PASS (tangent geometry, trim, profile area, Russian rejections, '
  + 'atomic rollback/no redo pollution, undo/redo, roundtrip, constraints/dimensions, solver, session commit)');
