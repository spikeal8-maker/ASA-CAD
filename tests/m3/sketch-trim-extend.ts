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
import {
  applySketchGrowthCommand,
  getSketchGrowthCommandAvailability,
  isSketchGrowthCommandId,
} from '../../src/application/commands/SketchCommandHandlers';
import { planSketchExtend } from '../../src/application/SketchExtendPlanner';
import { planSketchTrim } from '../../src/application/SketchTrimPlanner';
import {
  closeFusionTrimExtend,
  executeFusionTrimExtendPick,
  getFusionTrimExtendStateFor,
  hasTrimExtendEligibleEntity,
  openFusionTrimExtend,
  registerFusionTrimExtendApplication,
  setFusionTrimExtendError,
  subscribeFusionTrimExtend,
  syncFusionTrimExtendContext,
  toggleFusionTrimExtend,
} from '../../src/web/fusion/FusionTrimExtend';

class NoopRuntime implements CadRuntimeAdapter {
  async recompute(): Promise<CadRuntimeRecomputeResult> {
    return { ok: true, diagnostics: [], runtimeRevision: 'sketch-trim-extend-test' };
  }
  async captureReference(): Promise<never> { throw new Error('captureReference is not used by trim/extend test'); }
  dispose(): void {}
}

const near = (actual: number, expected: number, tolerance = 1e-6, label = 'value') => {
  assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance, `${label}: expected ${expected}, got ${actual}`);
};
const pointNear = (actual: readonly [number, number], expected: readonly [number, number], label = 'point', tolerance = 1e-6) => {
  near(actual[0], expected[0], tolerance, `${label}.x`);
  near(actual[1], expected[1], tolerance, `${label}.y`);
};

async function newPartApp(title: string, withSketch = true) {
  const app = new CadApplicationImpl(createEmptyCadDocument('part', { title }), new NoopRuntime());
  const part = () => app.getDocument() as CadPartDocument;
  let sketchId = '' as CadSketchId;
  if (withSketch) {
    const created = await app.execute({ id: 'sketch.create', payload: { support: 'XY' } });
    assert.equal(created.ok, true, created.error?.message);
    sketchId = created.createdIds?.[0] as CadSketchId;
  }
  return { app, sketchId, part };
}

type LineExtra = {
  coincidentFrom?: { entityId: CadSketchEntityId; point?: 'a' | 'b' | 'c' };
  coincidentTo?: { entityId: CadSketchEntityId; point?: 'a' | 'b' | 'c' };
  orientation?: 'horizontal' | 'vertical';
  lengthDimension?: number;
};

async function addLine(
  app: CadApplicationImpl, sketchId: CadSketchId,
  from: readonly [number, number], to: readonly [number, number], extra: LineExtra = {},
): Promise<CadSketchEntityId> {
  const result = await app.execute({ id: 'sketch.line', payload: { sketchId, from, to, ...extra } });
  assert.equal(result.ok, true, result.error?.message);
  return result.createdIds?.[0] as CadSketchEntityId;
}
async function addCircle(
  app: CadApplicationImpl, sketchId: CadSketchId,
  center: readonly [number, number], diameter: number,
): Promise<CadSketchEntityId> {
  const result = await app.execute({ id: 'sketch.circle', payload: { sketchId, center, diameter } });
  assert.equal(result.ok, true, result.error?.message);
  return result.createdIds?.[0] as CadSketchEntityId;
}
async function addArc(
  app: CadApplicationImpl, sketchId: CadSketchId,
  center: readonly [number, number], start: readonly [number, number], end: readonly [number, number],
): Promise<CadSketchEntityId> {
  const result = await app.execute({ id: 'sketch.arc', payload: { sketchId, center, start, end } });
  assert.equal(result.ok, true, result.error?.message);
  return result.createdIds?.[0] as CadSketchEntityId;
}
function entityOf(part: CadPartDocument, id: CadSketchEntityId): CadSketchEntity {
  const found = part.sketches[0].entities.find((item) => item.id === id);
  assert.ok(found, `entity ${id} must exist`);
  return found;
}
function lineOf(part: CadPartDocument, id: CadSketchEntityId) {
  const found = entityOf(part, id);
  assert.equal(found.type, 'line');
  return found.type === 'line' ? found.data : { from: [0, 0] as const, to: [0, 0] as const };
}
function arcOf(part: CadPartDocument, id: CadSketchEntityId) {
  const found = entityOf(part, id);
  assert.equal(found.type, 'arc');
  assert.ok(found.type === 'arc');
  return found.type === 'arc' ? found.data : { center: [0, 0] as const, radius: 0, startAngle: 0, endAngle: 0 };
}

// Command registration and availability follow real sketch eligibility.
assert.equal(isSketchGrowthCommandId('sketch.trim'), true);
assert.equal(isSketchGrowthCommandId('sketch.extend'), true);
{
  const { app, sketchId, part } = await newPartApp('Availability');
  assert.equal(getSketchGrowthCommandAvailability(part(), 'sketch.trim').enabled, false);
  assert.equal(getSketchGrowthCommandAvailability(part(), 'sketch.extend').enabled, false);
  assert.match(getSketchGrowthCommandAvailability(part(), 'sketch.trim').reason ?? '', /sketch/i);
  await app.execute({ id: 'sketch.circle', payload: { sketchId, center: [0, 0], diameter: 10 } });
  assert.equal(getSketchGrowthCommandAvailability(part(), 'sketch.trim').enabled, true);
  assert.equal(getSketchGrowthCommandAvailability(part(), 'sketch.extend').enabled, false, 'circle alone cannot be extended');
  await addLine(app, sketchId, [0, 0], [10, 0]);
  assert.equal(getSketchGrowthCommandAvailability(part(), 'sketch.extend').enabled, true);
  const initial = createEmptyCadDocument('part', { title: 'No sketches' });
  assert.equal(getSketchGrowthCommandAvailability(initial as CadPartDocument, 'sketch.trim').enabled, false);
  app.dispose();
}

// Line-line trim: asymmetric middle segment removed, ID preserved for primary, secondary appended.
{
  const { app, sketchId, part } = await newPartApp('Line-line trim');
  const target = await addLine(app, sketchId, [0, 0], [10, 0]);
  const leftBoundary = await addLine(app, sketchId, [1, -5], [1, 5]);
  const rightBoundary = await addLine(app, sketchId, [9, -5], [9, 5]);
  const before = serializeCadDocument(part());
  const result = await app.execute({
    id: 'sketch.trim', payload: { sketchId, entityId: target, point: [2, 0] },
  });
  assert.equal(result.ok, true, result.error?.message);
  assert.equal(result.createdIds?.length, 1);
  const secondary = result.createdIds?.[0] as CadSketchEntityId;
  assert.notEqual(secondary, target);
  assert.equal(result.createdIds?.includes(leftBoundary), false);
  assert.equal(result.createdIds?.includes(rightBoundary), false);
  assert.equal(part().sketches[0].entities.length, 4);
  const primaryData = lineOf(part(), target);
  pointNear(primaryData.from, [0, 0], 'primary.from');
  pointNear(primaryData.to, [1, 0], 'primary.to');
  const secondaryData = lineOf(part(), secondary);
  pointNear(secondaryData.from, [9, 0], 'secondary.from');
  pointNear(secondaryData.to, [10, 0], 'secondary.to');
  const after = serializeCadDocument(part());
  const roundTrip = parseCadDocument(after) as CadPartDocument;
  assert.deepEqual(roundTrip.sketches[0].entities, part().sketches[0].entities, 'trimmed entities must survive parse roundtrip');
  assert.equal((await app.undo()).ok, true);
  assert.equal(serializeCadDocument(part()), before, 'undo must restore pre-trim document exactly');
  assert.equal((await app.redo()).ok, true);
  assert.equal(serializeCadDocument(part()), after, 'redo must restore exact trim including secondary ID');
  app.dispose();
}

// Single-intersection trim removes from intersection to the clicked open end, both sides.
{
  const { app, sketchId, part } = await newPartApp('Single intersection line trim');
  const target = await addLine(app, sketchId, [0, 0], [10, 0]);
  await addLine(app, sketchId, [4, -5], [4, 5]);
  const middle = serializeCadDocument(part());
  const right = await app.execute({ id: 'sketch.trim', payload: { sketchId, entityId: target, point: [4.4, 0] } });
  assert.equal(right.ok, true, right.error?.message);
  assert.equal(part().sketches[0].entities.length, 2);
  pointNear(lineOf(part(), target).from, [0, 0], 'keep start');
  pointNear(lineOf(part(), target).to, [4, 0], 'trim to intersection');
  assert.equal((await app.undo()).ok, true);
  assert.equal(serializeCadDocument(part()), middle);
  const left = await app.execute({ id: 'sketch.trim', payload: { sketchId, entityId: target, point: [3.6, 0] } });
  assert.equal(left.ok, true, left.error?.message);
  pointNear(lineOf(part(), target).from, [4, 0], 'trim from intersection');
  pointNear(lineOf(part(), target).to, [10, 0], 'keep end');
  app.dispose();
}

// Asymmetric single-intersection trim: clicking the short right side near the cut must remove the right side.
{
  const { app, sketchId, part } = await newPartApp('Asymmetric line trim');
  const target = await addLine(app, sketchId, [0, 0], [10, 0]);
  await addLine(app, sketchId, [2, -5], [2, 5]);
  const result = await app.execute({ id: 'sketch.trim', payload: { sketchId, entityId: target, point: [3, 0] } });
  assert.equal(result.ok, true, result.error?.message);
  pointNear(lineOf(part(), target).from, [0, 0], 'asymmetric keep start');
  pointNear(lineOf(part(), target).to, [2, 0], 'asymmetric trim to cut');
  app.dispose();
}

// Line-circle trim: both circle intersections bound the removed middle segment.
{
  const { app, sketchId, part } = await newPartApp('Line-circle trim');
  const target = await addLine(app, sketchId, [-5, 0], [5, 0]);
  await addCircle(app, sketchId, [0, 0], 6);
  const result = await app.execute({ id: 'sketch.trim', payload: { sketchId, entityId: target, point: [2.8, 0] } });
  assert.equal(result.ok, true, result.error?.message);
  assert.equal(result.createdIds?.length, 1);
  pointNear(lineOf(part(), target).to, [-3, 0], 'line-circle primary');
  pointNear(lineOf(part(), result.createdIds?.[0] as CadSketchEntityId).from, [3, 0], 'line-circle secondary');
  pointNear(lineOf(part(), result.createdIds?.[0] as CadSketchEntityId).to, [5, 0], 'line-circle secondary end');
  app.dispose();
}

// Closed circle with two intersections becomes the complementary arc; <2 intersections rejected.
{
  const { app, sketchId, part } = await newPartApp('Circle trim');
  const circle = await addCircle(app, sketchId, [0, 0], 20);
  await addLine(app, sketchId, [-20, 0], [20, 0]);
  const diameterDimension = await app.execute({ id: 'dimension.diameter', payload: { sketchId, entityId: circle, value: 20 } });
  assert.equal(diameterDimension.ok, true, diameterDimension.error?.message);
  const result = await app.execute({ id: 'sketch.trim', payload: { sketchId, entityId: circle, point: [0, 10] } });
  assert.equal(result.ok, true, result.error?.message);
  assert.equal(result.createdIds, undefined, 'circle trim mutates the circle in place using the same ID');
  assert.equal(entityOf(part(), circle).type, 'arc');
  const arc = arcOf(part(), circle);
  near(arc.startAngle, Math.PI, 1e-6, 'circle trim arc start');
  near(arc.endAngle - arc.startAngle, Math.PI, 1e-6, 'circle trim arc sweep');
  near(arc.radius, 10, 1e-9, 'circle trim arc radius');
  assert.ok((result.warnings?.length ?? 0) > 0, 'incompatible diameter dimension must be reported');
  assert.equal(part().dimensions.some((item) => item.id === diameterDimension.createdIds?.[0]), false);
  assert.equal(part().sketches[0].dimensionIds.includes(diameterDimension.createdIds?.[0] as never), false);
  const parsed = parseCadDocument(serializeCadDocument(part())) as CadPartDocument;
  assert.equal(entityOf(parsed, circle).type, 'arc');
}
{
  const { app, sketchId, part } = await newPartApp('Circle one intersection reject');
  const circle = await addCircle(app, sketchId, [0, 0], 20);
  await addLine(app, sketchId, [-20, 0], [0, 0]);
  const before = serializeCadDocument(part());
  const result = await app.execute({ id: 'sketch.trim', payload: { sketchId, entityId: circle, point: [0, 10] } });
  assert.equal(result.ok, false);
  assert.match(result.error?.message ?? '', /не менее двух пересечений/);
  assert.equal(serializeCadDocument(part()), before, 'rejected circle trim must not mutate document');
  app.dispose();
}

// Asymmetric circle trim: click inside the large 60..300 arc near 60 removes that arc, keeping 300..60.
{
  const { app, sketchId, part } = await newPartApp('Asymmetric circle trim');
  const circle = await addCircle(app, sketchId, [0, 0], 20);
  await addLine(app, sketchId, [5, -20], [5, 20]);
  const angle = (70 * Math.PI) / 180;
  const result = await app.execute({
    id: 'sketch.trim', payload: { sketchId, entityId: circle, point: [10 * Math.cos(angle), 10 * Math.sin(angle)] },
  });
  assert.equal(result.ok, true, result.error?.message);
  const arc = arcOf(part(), circle);
  near(arc.startAngle, (5 * Math.PI) / 3, 1e-6, 'asymmetric circle remaining start');
  near(arc.endAngle - arc.startAngle, (2 * Math.PI) / 3, 1e-6, 'asymmetric circle remaining sweep');
  near(arc.radius, 10, 1e-9, 'asymmetric circle radius');
  app.dispose();
}

// Asymmetric arc trim: click inside the large 60..180 arc near 60 keeps only 0..60.
{
  const { app, sketchId, part } = await newPartApp('Asymmetric arc trim');
  const arcId = await addArc(app, sketchId, [0, 0], [10, 0], [-10, 0]);
  await addLine(app, sketchId, [5, 0], [5, 10]);
  const angle = (70 * Math.PI) / 180;
  const result = await app.execute({
    id: 'sketch.trim', payload: { sketchId, entityId: arcId, point: [10 * Math.cos(angle), 10 * Math.sin(angle)] },
  });
  assert.equal(result.ok, true, result.error?.message);
  assert.equal(result.createdIds, undefined);
  const arc = arcOf(part(), arcId);
  near(arc.startAngle, 0, 1e-6, 'asymmetric arc keep start');
  near(arc.endAngle - arc.startAngle, Math.PI / 3, 1e-6, 'asymmetric arc keep sweep');
  app.dispose();
}

// Arc trim: two intersections split the arc and one intersection trims the clicked end.
{
  const { app, sketchId, part } = await newPartApp('Arc intersections trim');
  const arcId = await addArc(app, sketchId, [0, 0], [10, 0], [-10, 0]);
  await addLine(app, sketchId, [5, 0], [5, 10]);
  await addLine(app, sketchId, [-5, 0], [-5, 10]);
  const result = await app.execute({ id: 'sketch.trim', payload: { sketchId, entityId: arcId, point: [0, 10] } });
  assert.equal(result.ok, true, result.error?.message);
  assert.equal(result.createdIds?.length, 1);
  const primary = arcOf(part(), arcId);
  near(primary.startAngle, 0, 1e-6, 'arc primary start');
  near(primary.endAngle - primary.startAngle, Math.PI / 3, 1e-6, 'arc primary sweep');
  const secondary = arcOf(part(), result.createdIds?.[0] as CadSketchEntityId);
  near(secondary.startAngle, (2 * Math.PI) / 3, 1e-6, 'arc secondary start');
  near(secondary.endAngle - secondary.startAngle, Math.PI / 3, 1e-6, 'arc secondary sweep');
  app.dispose();
}
{
  const { app, sketchId, part } = await newPartApp('Arc single intersection trim');
  const arcId = await addArc(app, sketchId, [0, 0], [10, 0], [0, 10]);
  await addLine(app, sketchId, [7, 0], [7, 10]);
  const expectedCut = Math.acos(0.7);
  const before = serializeCadDocument(part());
  const nearCutEnd = (50 * Math.PI) / 180;
  const endSide = await app.execute({
    id: 'sketch.trim', payload: { sketchId, entityId: arcId, point: [10 * Math.cos(nearCutEnd), 10 * Math.sin(nearCutEnd)] },
  });
  assert.equal(endSide.ok, true, endSide.error?.message);
  assert.equal(endSide.createdIds, undefined);
  near(arcOf(part(), arcId).endAngle - arcOf(part(), arcId).startAngle, expectedCut, 1e-6, 'arc end trim sweep');
  assert.equal((await app.undo()).ok, true);
  assert.equal(serializeCadDocument(part()), before);
  const nearCutStart = (10 * Math.PI) / 180;
  const startSide = await app.execute({
    id: 'sketch.trim', payload: { sketchId, entityId: arcId, point: [10 * Math.cos(nearCutStart), 10 * Math.sin(nearCutStart)] },
  });
  assert.equal(startSide.ok, true, startSide.error?.message);
  const trimmed = arcOf(part(), arcId);
  near(trimmed.startAngle, expectedCut, 1e-6, 'arc start trim origin');
  near(trimmed.endAngle - trimmed.startAngle, Math.PI / 2 - expectedCut, 1e-6, 'arc start trim sweep');
  app.dispose();
}

// Extend line to nearest finite boundary at the picked endpoint.
{
  const { app, sketchId, part } = await newPartApp('Extend line');
  const target = await addLine(app, sketchId, [0, 0], [5, 0]);
  await addLine(app, sketchId, [10, -5], [10, 5]);
  await addLine(app, sketchId, [20, -5], [20, 5]);
  const before = serializeCadDocument(part());
  const result = await app.execute({ id: 'sketch.extend', payload: { sketchId, entityId: target, point: [4.8, 0] } });
  assert.equal(result.ok, true, result.error?.message);
  assert.equal(part().sketches[0].entities.length, 3);
  pointNear(lineOf(part(), target).from, [0, 0], 'extended line from');
  pointNear(lineOf(part(), target).to, [10, 0], 'extended line to nearest boundary');
  const after = serializeCadDocument(part());
  assert.equal((await app.undo()).ok, true);
  assert.equal(serializeCadDocument(part()), before, 'extend must be a single undo frame');
  assert.equal((await app.undo()).ok, true, 'second undo reverses boundary creation');
  assert.equal(serializeCadDocument(part()) !== after, true);
  app.dispose();
}
{
  const { app, sketchId, part } = await newPartApp('Extend line start');
  const target = await addLine(app, sketchId, [5, 0], [10, 0]);
  await addLine(app, sketchId, [0, -5], [0, 5]);
  const result = await app.execute({ id: 'sketch.extend', payload: { sketchId, entityId: target, point: [5.2, 0] } });
  assert.equal(result.ok, true, result.error?.message);
  pointNear(lineOf(part(), target).from, [0, 0], 'extended line start');
  pointNear(lineOf(part(), target).to, [10, 0], 'extended line end unchanged');
  app.dispose();
}

// Extend arc to boundary at both ends, including wrap-around start normalization.
{
  const { app, sketchId, part } = await newPartApp('Extend arc end');
  const arcId = await addArc(app, sketchId, [0, 0], [10, 0], [0, 10]);
  await addLine(app, sketchId, [-15, 0], [-5, 0]);
  const result = await app.execute({ id: 'sketch.extend', payload: { sketchId, entityId: arcId, point: [0, 9.8] } });
  assert.equal(result.ok, true, result.error?.message);
  const extended = arcOf(part(), arcId);
  near(extended.startAngle, 0, 1e-6, 'arc extend end start');
  near(extended.endAngle - extended.startAngle, Math.PI, 1e-6, 'arc extend end sweep');
  app.dispose();
}
{
  const { app, sketchId, part } = await newPartApp('Extend arc start');
  const arcId = await addArc(app, sketchId, [0, 0], [10, 0], [0, 10]);
  await addLine(app, sketchId, [5, -15], [5, 15]);
  const result = await app.execute({ id: 'sketch.extend', payload: { sketchId, entityId: arcId, point: [9.8, 0] } });
  assert.equal(result.ok, true, result.error?.message);
  const extended = arcOf(part(), arcId);
  near(extended.startAngle, (5 * Math.PI) / 3, 1e-6, 'arc extend start angle wrapped');
  near(extended.endAngle - extended.startAngle, (5 * Math.PI) / 6, 1e-6, 'arc extend start sweep');
  const parsed = parseCadDocument(serializeCadDocument(part())) as CadPartDocument;
  near(arcOf(parsed, arcId).startAngle, (5 * Math.PI) / 3, 1e-6, 'wrapped arc survives parse');
  app.dispose();
}

// No boundary, closed circle, overlap/identical, degenerate, and rollback invariants.
{
  const { app, sketchId, part } = await newPartApp('Extend rejections');
  const isolated = await addLine(app, sketchId, [0, 0], [5, 0]);
  const beforeExtend = serializeCadDocument(part());
  const noBoundary = await app.execute({ id: 'sketch.extend', payload: { sketchId, entityId: isolated, point: [4.5, 0] } });
  assert.equal(noBoundary.ok, false);
  assert.match(noBoundary.error?.message ?? '', /Продление не нашло/);
  assert.equal(serializeCadDocument(part()), beforeExtend);
  const circle = await addCircle(app, sketchId, [0, 0], 10);
  const beforeCircle = serializeCadDocument(part());
  const closed = await app.execute({ id: 'sketch.extend', payload: { sketchId, entityId: circle, point: [5, 0] } });
  assert.equal(closed.ok, false);
  assert.match(closed.error?.message ?? '', /Замкнутую окружность/);
  assert.equal(serializeCadDocument(part()), beforeCircle);
  const noIntersectionTrim = await app.execute({ id: 'sketch.trim', payload: { sketchId, entityId: isolated, point: [2, 0] } });
  assert.equal(noIntersectionTrim.ok, false);
  assert.match(noIntersectionTrim.error?.message ?? '', /не пересекается/);
  assert.equal(serializeCadDocument(part()), beforeCircle);
  app.dispose();
}
{
  const { app, sketchId, part } = await newPartApp('Overlap and history');
  const first = await addLine(app, sketchId, [0, 0], [10, 0]);
  const afterFirst = serializeCadDocument(part());
  const duplicate = await addLine(app, sketchId, [0, 0], [10, 0]);
  const afterSecond = serializeCadDocument(part());
  const duplicateTrim = await app.execute({ id: 'sketch.trim', payload: { sketchId, entityId: first, point: [5, 0] } });
  assert.equal(duplicateTrim.ok, false);
  assert.match(duplicateTrim.error?.message ?? '', /совпадают или перекрываются/);
  assert.equal(serializeCadDocument(part()), afterSecond);
  const duplicateExtend = await app.execute({ id: 'sketch.extend', payload: { sketchId, entityId: duplicate, point: [9, 0] } });
  assert.equal(duplicateExtend.ok, false);
  assert.match(duplicateExtend.error?.message ?? '', /совпадают или перекрываются/);
  assert.equal(serializeCadDocument(part()), afterSecond);
  assert.equal((await app.undo()).ok, true);
  assert.equal(serializeCadDocument(part()), afterFirst, 'failed operations must not add undo frames');
  assert.equal((await app.redo()).ok, true);
  assert.equal(serializeCadDocument(part()), afterSecond);
  const degenerate = { id: 'entity_degenerate' as CadSketchEntityId, type: 'line', data: { from: [2, 2], to: [2, 2] } };
  part().sketches[0].entities.push(degenerate);
  const withDegenerate = serializeCadDocument(part());
  const degenerateTrim = await app.execute({ id: 'sketch.trim', payload: { sketchId, entityId: degenerate.id, point: [2, 2] } });
  assert.equal(degenerateTrim.ok, false);
  assert.match(degenerateTrim.error?.message ?? '', /вырожден/);
  assert.equal(serializeCadDocument(part()), withDegenerate);
  const degenerateExtend = await app.execute({ id: 'sketch.extend', payload: { sketchId, entityId: degenerate.id, point: [2, 2] } });
  assert.equal(degenerateExtend.ok, false);
  assert.match(degenerateExtend.error?.message ?? '', /вырожден/);
  const plan = planSketchTrim(part().sketches[0].entities, degenerate.id, [2, 2]);
  assert.equal(plan.ok, false);
  const extendPlan = planSketchExtend(part().sketches[0].entities, degenerate.id, [2, 2]);
  assert.equal(extendPlan.ok, false);
  app.dispose();
}

// Direct handler rejection is self-atomic before creating a secondary entity.
{
  const part = createEmptyCadDocument('part', { title: 'Direct handler' }) as CadPartDocument;
  const sketchId = applySketchGrowthCommand(part, { id: 'sketch.create', payload: { support: 'XY' } }).createdIds?.[0] as CadSketchId;
  const a = applySketchGrowthCommand(part, { id: 'sketch.line', payload: { sketchId, from: [0, 0], to: [10, 0] } }).createdIds?.[0] as CadSketchEntityId;
  applySketchGrowthCommand(part, { id: 'sketch.line', payload: { sketchId, from: [0, 0], to: [10, 0] } });
  const before = serializeCadDocument(part);
  assert.throws(() => applySketchGrowthCommand(part, { id: 'sketch.trim', payload: { sketchId, entityId: a, point: [5, 0] } }), /совпадают или перекрываются/);
  assert.equal(serializeCadDocument(part), before, 'direct rejected handler leaves document untouched');
}

// Constraints and dimensions are kept/updated when valid and dropped with warnings when not.
let solver: PlaneGCSSketchSolverRuntime | null = null;
{
  const { app, sketchId, part } = await newPartApp('Constraint and dimension reconciliation');
  const target = await addLine(app, sketchId, [0, 0], [10, 0], { orientation: 'horizontal', lengthDimension: 10 });
  await addLine(app, sketchId, [4, -5], [4, 5]);
  assert.equal(part().constraints.length, 1);
  assert.equal(part().dimensions.length, 1);
  const result = await app.execute({ id: 'sketch.trim', payload: { sketchId, entityId: target, point: [7, 0] } });
  assert.equal(result.ok, true, result.error?.message);
  pointNear(lineOf(part(), target).from, [0, 0], 'constrained trim from');
  pointNear(lineOf(part(), target).to, [4, 0], 'constrained trim to');
  assert.equal(part().constraints.length, 1);
  assert.equal(part().constraints[0].type, 'horizontal');
  assert.equal(part().dimensions.length, 1);
  assert.equal(part().dimensions[0].type, 'linear');
  near(part().dimensions[0].value, 4, 1e-6, 'linear dimension updated to trimmed length');
  assert.ok((result.warnings ?? []).some((message) => /пересчитан/.test(message)),
    'recalculated dimension must be reported in warnings');
  assert.ok(part().sketches[0].constraintIds.includes(part().constraints[0].id));
  assert.ok(part().sketches[0].dimensionIds.includes(part().dimensions[0].id));
  const roundTrip = parseCadDocument(serializeCadDocument(part())) as CadPartDocument;
  assert.equal(roundTrip.constraints.length, 1);
  assert.equal(roundTrip.dimensions.length, 1);
  solver = new PlaneGCSSketchSolverRuntime();
  await solver.init();
  const solved = solver.solve(part(), sketchId);
  assert.equal(solved.ok, true, solved.diagnostics.map((item) => item.message).join('; '));
  assert.equal(solved.converged, true);
  app.dispose();
}
{
  const { app, sketchId, part } = await newPartApp('Coincident reconciliation');
  const support = await addLine(app, sketchId, [0, 0], [0, 5]);
  const target = await addLine(app, sketchId, [0, 0], [10, 0], { coincidentFrom: { entityId: support, point: 'a' } });
  await addLine(app, sketchId, [4, -5], [4, 5]);
  const before = serializeCadDocument(part());
  const dropped = await app.execute({ id: 'sketch.trim', payload: { sketchId, entityId: target, point: [1, 0] } });
  assert.equal(dropped.ok, true, dropped.error?.message);
  assert.ok((dropped.warnings?.length ?? 0) > 0, 'dropped coincident must produce a warning');
  assert.equal(part().constraints.some((item) => item.type === 'coincident'), false);
  assert.equal(part().sketches[0].constraintIds.length, 0);
  pointNear(lineOf(part(), target).from, [4, 0], 'coincident dropped trim');
  assert.equal((await app.undo()).ok, true);
  assert.equal(serializeCadDocument(part()), before);
  const kept = await app.execute({ id: 'sketch.trim', payload: { sketchId, entityId: target, point: [7, 0] } });
  assert.equal(kept.ok, true, kept.error?.message);
  assert.equal((kept.warnings?.length ?? 0), 0);
  assert.equal(part().constraints.filter((item) => item.type === 'coincident').length, 1);
  assert.equal(part().sketches[0].constraintIds.length, 1);
  app.dispose();
}
{
  const { app, sketchId, part } = await newPartApp('Fixed rejection');
  const target = await addLine(app, sketchId, [0, 0], [10, 0]);
  await addLine(app, sketchId, [4, -5], [4, 5]);
  const fixed = await app.execute({
    id: 'constraint.fixed',
    payload: { sketchId, entityId: target, frozenGeometry: { type: 'line', from: [0, 0], to: [10, 0] } },
  });
  assert.equal(fixed.ok, true, fixed.error?.message);
  const before = serializeCadDocument(part());
  const trim = await app.execute({ id: 'sketch.trim', payload: { sketchId, entityId: target, point: [7, 0] } });
  assert.equal(trim.ok, false);
  assert.match(trim.error?.message ?? '', /Fixed sketch entity/);
  const extend = await app.execute({ id: 'sketch.extend', payload: { sketchId, entityId: target, point: [9.5, 0] } });
  assert.equal(extend.ok, false);
  assert.match(extend.error?.message ?? '', /Fixed sketch entity/);
  assert.equal(serializeCadDocument(part()), before);
  app.dispose();
}

// UI session store: lifecycle, command execution, error feedback, undo/redo, replacement reset.
{
  const sessionApp = new CadApplicationImpl(createEmptyCadDocument('part', { title: 'Trim/extend session' }), new NoopRuntime());
  const release = registerFusionTrimExtendApplication(sessionApp);
  const part = () => sessionApp.getDocument() as CadPartDocument;
  const sessionSketchId = (await sessionApp.execute({ id: 'sketch.create', payload: { support: 'XY' } })).createdIds?.[0] as CadSketchId;
  assert.equal(hasTrimExtendEligibleEntity(part().sketches[0], 'trim'), false);
  assert.equal(hasTrimExtendEligibleEntity(part().sketches[0], 'extend'), false);
  assert.equal(openFusionTrimExtend('trim', sessionSketchId), false, 'empty sketch cannot open trim');
  const target = await addLine(sessionApp, sessionSketchId, [0, 0], [10, 0]);
  await addLine(sessionApp, sessionSketchId, [4, -5], [4, 5]);
  await addLine(sessionApp, sessionSketchId, [8, -5], [8, 5]);
  assert.equal(hasTrimExtendEligibleEntity(part().sketches[0], 'trim'), true);
  assert.equal(hasTrimExtendEligibleEntity(part().sketches[0], 'extend'), true);
  assert.equal(openFusionTrimExtend('trim', 'sketch_missing' as CadSketchId), false);
  let notifications = 0;
  const unsubscribe = subscribeFusionTrimExtend(() => { notifications++; });
  assert.equal(openFusionTrimExtend('trim', sessionSketchId), true);
  assert.equal(getFusionTrimExtendStateFor(sessionApp.getDocument()).tool, 'trim');
  toggleFusionTrimExtend('trim', sessionSketchId);
  assert.equal(getFusionTrimExtendStateFor(sessionApp.getDocument()).tool, null);
  toggleFusionTrimExtend('trim', sessionSketchId);
  assert.equal(getFusionTrimExtendStateFor(sessionApp.getDocument()).tool, 'trim');
  syncFusionTrimExtendContext(sessionApp.getDocument(), { workspace: 'solid', activeSketchId: sessionSketchId, activeCommand: null });
  assert.equal(getFusionTrimExtendStateFor(sessionApp.getDocument()).tool, null, 'leaving sketch closes tool');
  openFusionTrimExtend('trim', sessionSketchId);
  syncFusionTrimExtendContext(sessionApp.getDocument(), { workspace: 'sketch', activeSketchId: sessionSketchId, activeCommand: 'sketch.line' });
  assert.equal(getFusionTrimExtendStateFor(sessionApp.getDocument()).tool, null, 'another active command closes tool');
  openFusionTrimExtend('extend', sessionSketchId);
  assert.equal(getFusionTrimExtendStateFor(sessionApp.getDocument()).tool, 'extend');
  openFusionTrimExtend('trim', sessionSketchId);
  setFusionTrimExtendError('Проверочная ошибка');
  assert.equal(getFusionTrimExtendStateFor(sessionApp.getDocument()).error, 'Проверочная ошибка');
  const beforeTrim = serializeCadDocument(sessionApp.getDocument());
  const pick = await executeFusionTrimExtendPick(target, [7.6, 0]);
  assert.equal(pick?.ok, true, pick?.error?.message);
  let state = getFusionTrimExtendStateFor(sessionApp.getDocument());
  assert.equal(state.tool, 'trim', 'tool stays active for repeated picks');
  assert.equal(state.busy, false);
  assert.equal(state.error, null);
  assert.match(state.notice ?? '', /Обрезано/);
  const afterTrim = serializeCadDocument(sessionApp.getDocument());
  assert.equal((await sessionApp.undo()).ok, true);
  state = getFusionTrimExtendStateFor(sessionApp.getDocument());
  assert.equal(state.tool, 'trim', 'undo keeps tool active on same document');
  assert.equal(serializeCadDocument(sessionApp.getDocument()), beforeTrim);
  assert.equal((await sessionApp.redo()).ok, true);
  state = getFusionTrimExtendStateFor(sessionApp.getDocument());
  assert.equal(state.tool, 'trim', 'redo keeps tool active on same document');
  assert.equal(serializeCadDocument(sessionApp.getDocument()), afterTrim);
  const failed = await executeFusionTrimExtendPick(target, [2, 0]);
  assert.equal(failed?.ok, false);
  state = getFusionTrimExtendStateFor(sessionApp.getDocument());
  assert.equal(state.busy, false);
  assert.match(state.error ?? '', /не пересекается/);
  assert.equal(serializeCadDocument(sessionApp.getDocument()), afterTrim, 'failed pick leaves document unchanged');
  const unknown = await executeFusionTrimExtendPick('entity_missing' as CadSketchEntityId, [0, 0]);
  assert.equal(unknown?.ok, false);
  assert.match(getFusionTrimExtendStateFor(sessionApp.getDocument()).error ?? '', /недоступен/);
  syncFusionTrimExtendContext(sessionApp.getDocument(), { workspace: 'sketch', activeSketchId: 'sketch_other' as CadSketchId, activeCommand: null });
  assert.equal(getFusionTrimExtendStateFor(sessionApp.getDocument()).tool, null);
  openFusionTrimExtend('trim', sessionSketchId);
  closeFusionTrimExtend();
  assert.equal(getFusionTrimExtendStateFor(sessionApp.getDocument()).tool, null);
  openFusionTrimExtend('trim', sessionSketchId);
  await sessionApp.replaceDocument(createEmptyCadDocument('part', { title: 'Trim replacement' }));
  assert.equal(getFusionTrimExtendStateFor(sessionApp.getDocument()).tool, null, 'document replacement resets tool');
  assert.ok(notifications > 0);
  unsubscribe();
  release();
  assert.equal(getFusionTrimExtendStateFor(sessionApp.getDocument()).tool, null);
  sessionApp.dispose();
}

solver?.dispose();
console.log('ASA-CAD Sketch Trim/Extend PASS (line/arc/circle trim, line/arc extend, rejections, rollback, undo/redo, roundtrip, constraints/dimensions, session store)');
