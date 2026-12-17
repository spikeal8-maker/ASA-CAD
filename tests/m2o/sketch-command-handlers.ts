import assert from 'node:assert/strict';
import {
  CadApplicationImpl,
  createEmptyCadDocument,
  serializeCadDocument,
  type CadRuntimeAdapter,
  type CadRuntimeRecomputeResult,
  type CadRuntimeReferenceCaptureResult,
  type CadDimensionId,
  type CadPartDocument,
  type CadSketchEntityId,
  type CadSketchId,
} from '../../src';
import {
  SKETCH_GROWTH_COMMAND_IDS,
  applySketchGrowthCommand,
  getSketchGrowthCommandAvailability,
  isSketchGrowthCommandId,
} from '../../src/application/commands/SketchCommandHandlers';

class NoopRuntime implements CadRuntimeAdapter {
  async recompute(): Promise<CadRuntimeRecomputeResult> {
    return { ok: true, diagnostics: [], runtimeRevision: 'o6-test' };
  }

  async captureReference(): Promise<CadRuntimeReferenceCaptureResult> {
    throw new Error('captureReference is not used by O6 handler test');
  }

  dispose(): void {}
}

assert.ok(SKETCH_GROWTH_COMMAND_IDS.includes('sketch.rectangle'));
assert.ok(SKETCH_GROWTH_COMMAND_IDS.includes('constraint.coincident'));
assert.ok(SKETCH_GROWTH_COMMAND_IDS.includes('dimension.linear'));
assert.ok(SKETCH_GROWTH_COMMAND_IDS.includes('dimension.horizontal'));
assert.ok(SKETCH_GROWTH_COMMAND_IDS.includes('dimension.vertical'));
assert.ok(SKETCH_GROWTH_COMMAND_IDS.includes('dimension.radius'));
assert.ok(SKETCH_GROWTH_COMMAND_IDS.includes('dimension.angular'));
assert.ok(SKETCH_GROWTH_COMMAND_IDS.includes('part.dimension.setValue'));
assert.equal(isSketchGrowthCommandId('feature.extrude'), false);

const initial = createEmptyCadDocument('part', { title: 'O6 handler registry' });
assert.equal(getSketchGrowthCommandAvailability(initial, 'sketch.line').enabled, false);
assert.equal(getSketchGrowthCommandAvailability(initial, 'sketch.create').enabled, true);

const app = new CadApplicationImpl(initial, new NoopRuntime());
const sketchResult = await app.execute({ id: 'sketch.create', payload: { support: 'XY' } });
assert.equal(sketchResult.ok, true);
const sketchId = sketchResult.createdIds?.[0] as CadSketchId;
assert.ok(sketchId);
assert.equal(app.getCommandAvailability('sketch.rectangle').enabled, true);

const beforeInvalid = serializeCadDocument(app.getDocument());
const invalidRectangle = await app.execute({
  id: 'sketch.rectangle',
  payload: { sketchId, origin: [0, 0], width: -1, height: 40 },
});
assert.equal(invalidRectangle.ok, false);
assert.equal(
  serializeCadDocument(app.getDocument()),
  beforeInvalid,
  'failed extracted handler must roll the document back atomically in CadApplicationImpl',
);

const rectangle = await app.execute({
  id: 'sketch.rectangle',
  payload: { sketchId, origin: [0, 0], width: 60, height: 40 },
});
assert.equal(rectangle.ok, true);
const afterRectangle = serializeCadDocument(app.getDocument());
assert.notEqual(afterRectangle, beforeInvalid);

const undo = await app.undo();
assert.equal(undo.ok, true);
assert.equal(serializeCadDocument(app.getDocument()), beforeInvalid, 'undo stays centralized around extracted handlers');

const redo = await app.redo();
assert.equal(redo.ok, true);
assert.equal(serializeCadDocument(app.getDocument()), afterRectangle, 'redo stays centralized around extracted handlers');

const line = await app.execute({
  id: 'sketch.line',
  payload: { sketchId, from: [30, 20], to: [10, 5] },
});
assert.equal(line.ok, true);
const lineId = line.createdIds?.[0] as CadSketchEntityId;
assert.ok(lineId);

const beforeLinearValidation = serializeCadDocument(app.getDocument());

async function rejectLinearValue(value: number, label: string) {
  const result = await app.execute({
    id: 'dimension.linear',
    payload: { sketchId, entityIds: [lineId], value },
  });
  assert.equal(result.ok, false, `Linear ${label} must be rejected`);
  assert.match(result.error?.message ?? '', /positive finite/);
  assert.equal(
    serializeCadDocument(app.getDocument()),
    beforeLinearValidation,
    `rejected Linear ${label} must leave the document unchanged`,
  );
  const current = app.getDocument();
  if (current.kind !== 'part') throw new Error('Expected Part document');
  assert.equal(
    current.dimensions.some((dimension) => dimension.type === 'linear'),
    false,
    `rejected Linear ${label} must not persist a Linear dimension`,
  );
}

for (const [label, value] of [
  ['NaN', Number.NaN],
  ['positive infinity', Number.POSITIVE_INFINITY],
  ['negative infinity', Number.NEGATIVE_INFINITY],
  ['zero', 0],
  ['negative', -5],
] as const) {
  await rejectLinearValue(value, label);
}

const validLinear = await app.execute({
  id: 'dimension.linear',
  payload: { sketchId, entityIds: [lineId], value: 12, name: 'finite-linear' },
});
assert.equal(validLinear.ok, true, 'positive finite Linear value must succeed');
const validLinearId = validLinear.createdIds?.[0] as CadDimensionId;
assert.ok(validLinearId);
const afterValidLinear = app.getDocument();
if (afterValidLinear.kind !== 'part') throw new Error('Expected Part document');
const storedLinear = afterValidLinear.dimensions.find((dimension) => dimension.id === validLinearId);
assert.ok(storedLinear && storedLinear.type === 'linear');
assert.equal(storedLinear.value, 12);
assert.deepEqual(storedLinear.entityIds, [lineId]);

assert.equal(app.getCommandAvailability('dimension.horizontal').enabled, true);
assert.equal(app.getCommandAvailability('dimension.vertical').enabled, true);

const beforeHorizontal = serializeCadDocument(app.getDocument());
const horizontal = await app.execute({
  id: 'dimension.horizontal',
  payload: { sketchId, entityId: lineId, value: 40, name: 'width-x' },
});
assert.equal(horizontal.ok, true);
const horizontalId = horizontal.createdIds?.[0] as CadDimensionId;
assert.ok(horizontalId);
const afterHorizontal = serializeCadDocument(app.getDocument());
assert.notEqual(afterHorizontal, beforeHorizontal);

const undoHorizontal = await app.undo();
assert.equal(undoHorizontal.ok, true);
assert.equal(
  serializeCadDocument(app.getDocument()),
  beforeHorizontal,
  'horizontal dimension mutation must remain inside central application history',
);
const redoHorizontal = await app.redo();
assert.equal(redoHorizontal.ok, true);
assert.equal(serializeCadDocument(app.getDocument()), afterHorizontal);

const vertical = await app.execute({
  id: 'dimension.vertical',
  payload: { sketchId, entityId: lineId, value: 25, name: 'height-y' },
});
assert.equal(vertical.ok, true);
assert.ok(vertical.createdIds?.[0]);

const circle = await app.execute({
  id: 'sketch.circle',
  payload: { sketchId, center: [50, 10], diameter: 8 },
});
assert.equal(circle.ok, true);
const circleId = circle.createdIds?.[0] as CadSketchEntityId;
assert.ok(circleId);

const diameter = await app.execute({
  id: 'dimension.diameter',
  payload: { sketchId, entityId: circleId, value: 18 },
});
assert.equal(diameter.ok, true);
assert.ok(diameter.createdIds?.[0]);
const afterDiameter = serializeCadDocument(app.getDocument());

const circleRadius = await app.execute({
  id: 'dimension.radius',
  payload: { sketchId, entityId: circleId, value: 9, name: 'circle-radius' },
});
assert.equal(circleRadius.ok, true);
assert.ok(circleRadius.createdIds?.[0]);
const afterCircleRadius = serializeCadDocument(app.getDocument());

const invalidRadiusLine = await app.execute({
  id: 'dimension.radius',
  payload: { sketchId, entityId: lineId, value: 10 },
});
assert.equal(invalidRadiusLine.ok, false);
assert.match(invalidRadiusLine.error?.message ?? '', /requires a Circle or Arc entity, got line/);
assert.equal(serializeCadDocument(app.getDocument()), afterCircleRadius, 'invalid Line Radius target must roll back atomically');

const invalidRadiusValue = await app.execute({
  id: 'dimension.radius',
  payload: { sketchId, entityId: circleId, value: Number.POSITIVE_INFINITY },
});
assert.equal(invalidRadiusValue.ok, false);
assert.match(invalidRadiusValue.error?.message ?? '', /positive finite/);
assert.equal(serializeCadDocument(app.getDocument()), afterCircleRadius, 'non-finite Radius value must roll back atomically');

const invalidDiameterLine = await app.execute({
  id: 'dimension.diameter',
  payload: { sketchId, entityId: lineId, value: 20 },
});
assert.equal(invalidDiameterLine.ok, false);
assert.match(invalidDiameterLine.error?.message ?? '', /requires a Circle entity, got line/);
assert.equal(serializeCadDocument(app.getDocument()), afterCircleRadius, 'invalid Line Diameter target must roll back atomically');

const invalidDiameterValue = await app.execute({
  id: 'dimension.diameter',
  payload: { sketchId, entityId: circleId, value: Number.POSITIVE_INFINITY },
});
assert.equal(invalidDiameterValue.ok, false);
assert.match(invalidDiameterValue.error?.message ?? '', /positive finite/);
assert.equal(serializeCadDocument(app.getDocument()), afterCircleRadius, 'non-finite Diameter value must roll back atomically');

const beforeInvalidCircle = serializeCadDocument(app.getDocument());
const invalidHorizontalCircle = await app.execute({
  id: 'dimension.horizontal',
  payload: { sketchId, entityId: circleId, value: 15 },
});
assert.equal(invalidHorizontalCircle.ok, false);
assert.match(invalidHorizontalCircle.error?.message ?? '', /requires a Line entity/);
assert.equal(
  serializeCadDocument(app.getDocument()),
  beforeInvalidCircle,
  'invalid Circle target must roll back atomically',
);

const arc = await app.execute({
  id: 'sketch.arc',
  payload: { sketchId, center: [80, 20], start: [90, 20], end: [80, 30] },
});
assert.equal(arc.ok, true);
const arcId = arc.createdIds?.[0] as CadSketchEntityId;
assert.ok(arcId);
const beforeInvalidArc = serializeCadDocument(app.getDocument());

const arcRadius = await app.execute({
  id: 'dimension.radius',
  payload: { sketchId, entityId: arcId, value: 15, name: 'arc-radius' },
});
assert.equal(arcRadius.ok, true);
assert.ok(arcRadius.createdIds?.[0]);
const afterArcRadius = serializeCadDocument(app.getDocument());

const invalidDiameterArc = await app.execute({
  id: 'dimension.diameter',
  payload: { sketchId, entityId: arcId, value: 12 },
});
assert.equal(invalidDiameterArc.ok, false);
assert.match(invalidDiameterArc.error?.message ?? '', /requires a Circle entity, got arc/);
assert.equal(serializeCadDocument(app.getDocument()), afterArcRadius, 'invalid Arc Diameter target must roll back atomically');

const invalidVerticalArc = await app.execute({
  id: 'dimension.vertical',
  payload: { sketchId, entityId: arcId, value: 12 },
});
assert.equal(invalidVerticalArc.ok, false);
assert.match(invalidVerticalArc.error?.message ?? '', /requires a Line entity/);
assert.equal(
  serializeCadDocument(app.getDocument()),
  afterArcRadius,
  'invalid Arc target must roll back atomically',
);

// Direct sketch.line handler stays self-atomic: optional relations validate before any mutation.
const direct = createEmptyCadDocument('part', { title: 'atomic line handler' }) as CadPartDocument;
const directSketchId = applySketchGrowthCommand(direct, { id: 'sketch.create', payload: { support: 'XY' } }).createdIds?.[0] as CadSketchId;
const directBaseLine = applySketchGrowthCommand(direct, {
  id: 'sketch.line', payload: { sketchId: directSketchId, from: [0, 0], to: [4, 0] },
}).createdIds?.[0] as CadSketchEntityId;
const directBefore = serializeCadDocument(direct);
for (const [label, payload, pattern] of [
  ['zero length dimension', { sketchId: directSketchId, from: [0, 0], to: [4, 0], lengthDimension: 0 }, /positive finite/],
  ['non-finite length dimension', { sketchId: directSketchId, from: [0, 0], to: [4, 0], lengthDimension: Number.NaN }, /positive finite/],
  ['unknown coincident target', { sketchId: directSketchId, from: [0, 0], to: [4, 0], coincidentFrom: { entityId: 'entity_missing' as CadSketchEntityId, point: 'a' } }, /Unknown sketch entity/],
  ['missing coincident point', { sketchId: directSketchId, from: [0, 0], to: [4, 0], coincidentFrom: { entityId: directBaseLine } }, /endpoint a or b/],
  ['bad orientation', { sketchId: directSketchId, from: [0, 0], to: [4, 0], orientation: 'diagonal' }, /horizontal or vertical/],
] as const) {
  assert.throws(() => applySketchGrowthCommand(direct, { id: 'sketch.line', payload: payload as never }), pattern, label);
  assert.equal(serializeCadDocument(direct), directBefore, `${label} must not mutate the part`);
}
const directLine = applySketchGrowthCommand(direct, {
  id: 'sketch.line',
  payload: {
    sketchId: directSketchId, from: [30, 20], to: [30, 30], orientation: 'vertical', lengthDimension: 10,
    coincidentFrom: { entityId: directBaseLine, point: 'a' },
  },
});
assert.equal(directLine.ok, true);
const directLineId = directLine.createdIds?.[0] as CadSketchEntityId;
assert.ok(directLineId && directLineId.startsWith('entity_'));
const directSketch = direct.sketches.find(sketch => sketch.id === directSketchId)!;
assert.ok(directSketch.entities.some(entity => entity.id === directLineId));
assert.equal(directSketch.constraintIds.length, 2, 'line handler creates coincident and orientation constraints in one command');
assert.deepEqual(
  direct.dimensions.filter(dimension => dimension.entityIds[0] === directLineId).map(dimension => dimension.value),
  [10],
  'line handler creates its linear length dimension in the same command',
);

// Guarded rollback discards only the newest frame and never creates redo history.
const beforeDiscard = serializeCadDocument(app.getDocument());
const discardLine = await app.execute({
  id: 'sketch.line',
  payload: { sketchId, from: [40, 20], to: [40, 30], orientation: 'vertical', lengthDimension: 10 },
});
assert.equal(discardLine.ok, true);
assert.notEqual(serializeCadDocument(app.getDocument()), beforeDiscard);
const discarded = await app.discardLastChange();
assert.equal(discarded.changed, true);
assert.equal(serializeCadDocument(app.getDocument()), beforeDiscard, 'discardLastChange restores the pre-command document');
assert.equal((await app.redo()).changed, false, 'discardLastChange leaves no redo frame');
assert.equal((await app.undo()).changed, true, 'prior application history remains available after discardLastChange');

app.dispose();
console.log('M2O O6 Sketch handler behavior PASS (typed registry + atomic rollback + centralized undo/redo)');
