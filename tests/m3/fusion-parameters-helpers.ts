import assert from 'node:assert/strict';
import commandRegistryJson from '../../spec/ui/command-registry.v1.json';
import { CadApplicationImpl } from '../../src/application/CadApplicationImpl';
import type { CadRuntimeAdapter, CadRuntimeRecomputeResult } from '../../src/contracts/runtime';
import {
  createEmptyCadDocument, parseCadDocument, serializeCadDocument,
  type CadDimension, type CadPartDocument,
} from '../../src/contracts/document';
import type { CadDimensionId, CadSketchId } from '../../src/contracts/ids';
import { createCadUiActions, indexCadUiActions, type CadUiCommandDefinition } from '../../src/web/CadUiAction';
import { createM2CadUiActionBindings, type M2CadUiActionHandlers } from '../../src/web/M2CadUiActions';
import {
  buildFusionParameterModel, formatParameterInput, parameterLabel, parameterTypeLabel,
  parameterUnit, parameterValueError, parseParameterInput,
} from '../../src/web/fusion/FusionParametersModel';
import {
  closeFusionParameters, getFusionParametersHostFor, openFusionParameters,
  registerFusionParametersApplication, resetFusionParametersForDocument, subscribeFusionParameters,
} from '../../src/web/fusion/FusionParametersStore';
import {
  commitParameterValue, commitParameterValues, parameterBatchError,
} from '../../src/web/fusion/FusionParametersCommit';

function makeRuntime() {
  let failAfter = -1;
  let calls = 0;
  const runtime: CadRuntimeAdapter = {
    async recompute(): Promise<CadRuntimeRecomputeResult> {
      calls += 1;
      if (failAfter === 0) {
        failAfter = -1;
        return { ok: false, diagnostics: [{ severity: 'error', code: 'TEST_REBUILD', message: 'Перестроение не выполнено' }] };
      }
      if (failAfter > 0) failAfter -= 1;
      return { ok: true, diagnostics: [], runtimeRevision: String(calls) };
    },
    async captureReference() { throw new Error('not used'); },
    dispose() {},
  };
  return {
    runtime,
    failNextRebuild: () => { failAfter = 0; },
    failRebuildAfter: (successfulCalls: number) => { failAfter = successfulCalls; },
  };
}

function sketchWithRectangle(app: CadApplicationImpl) {
  return (async () => {
    assert.equal((await app.execute({ id: 'sketch.create', payload: { support: 'XY' } })).ok, true);
    const part = app.getDocument() as CadPartDocument;
    const sketchId = part.sketches[0].id;
    const rectangle = await app.execute({ id: 'sketch.rectangle', payload: { sketchId, origin: [-30, -20], width: 60, height: 40 } });
    assert.equal(rectangle.ok, true);
    const [first, second] = rectangle.createdIds!;
    const width = await app.execute({ id: 'dimension.horizontal', payload: { sketchId, entityId: first, value: 60, name: 'width' } });
    const height = await app.execute({ id: 'dimension.vertical', payload: { sketchId, entityId: second, value: 40, name: 'height' } });
    assert.equal(width.ok && height.ok, true);
    return { sketchId, widthId: width.createdIds![0] as CadDimensionId, heightId: height.createdIds![0] as CadDimensionId };
  })();
}

// Pure presentation/validation helpers.
assert.equal(parseParameterInput('80'), 80);
assert.equal(parseParameterInput(' 80,5 '), 80.5);
assert.equal(parseParameterInput('80.25'), 80.25);
assert.ok(Number.isNaN(parseParameterInput('')), 'empty input is not numeric');
assert.ok(Number.isNaN(parseParameterInput('abc')), 'text is not numeric');
assert.ok(Number.isNaN(parseParameterInput('1e3')), 'exponent form is not accepted by the numeric field');
assert.equal(formatParameterInput(60), '60');
assert.equal(formatParameterInput(12.5), '12,5');
assert.equal(formatParameterInput(12.34567), '12,3457');
assert.equal(parameterValueError('linear', 0), 'Значение должно быть больше 0 мм');
assert.equal(parameterValueError('diameter', -1), 'Значение должно быть больше 0 мм');
assert.equal(parameterValueError('radius', Number.NaN), 'Введите числовое значение');
assert.equal(parameterValueError('angular', 0), 'Угол должен быть больше 0°');
assert.equal(parameterValueError('angular', 180), 'Угол должен быть меньше 180°');
assert.equal(parameterValueError('angular', 179.9), null);
assert.equal(parameterValueError('horizontal', 60), null);
assert.equal(parameterTypeLabel('diameter'), 'Диаметральный размер');
assert.equal(parameterTypeLabel('radius'), 'Радиальный размер');
assert.equal(parameterUnit('angular'), '°');
assert.equal(parameterUnit('radius'), 'мм');

const modelDoc = createEmptyCadDocument('part', { title: 'Model' });
const sketch1: CadPartDocument['sketches'][number] = {
  id: 'sketch_1' as CadSketchId, name: 'Эскиз 1', support: 'XY', entities: [], constraintIds: [], dimensionIds: [],
};
const sketch2: CadPartDocument['sketches'][number] = {
  id: 'sketch_2' as CadSketchId, name: 'Эскиз 2', support: 'XZ', entities: [], constraintIds: [], dimensionIds: [],
};
const dims: CadDimension[] = [
  { id: 'dimension_1' as CadDimensionId, type: 'horizontal', entityIds: ['e1' as never], value: 60, driving: true, name: 'width' },
  { id: 'dimension_2' as CadDimensionId, type: 'vertical', entityIds: ['e2' as never], value: 40, driving: true, name: 'height' },
  { id: 'dimension_3' as CadDimensionId, type: 'diameter', entityIds: ['e3' as never], value: 12, driving: true, name: 'diameter' },
  { id: 'dimension_4' as CadDimensionId, type: 'radius', entityIds: ['e4' as never], value: 6, driving: true, name: 'radius' },
  { id: 'dimension_5' as CadDimensionId, type: 'angular', entityIds: ['e5' as never, 'e6' as never], value: 45, driving: true },
  { id: 'dimension_6' as CadDimensionId, type: 'linear', entityIds: ['e7' as never], value: 10, driving: false },
];
modelDoc.sketches.push(sketch1, sketch2);
modelDoc.dimensions.push(...dims);
sketch1.dimensionIds.push(...dims.slice(0, 2).map((item) => item.id));
sketch2.dimensionIds.push(...dims.slice(2, 5).map((item) => item.id));
const model = buildFusionParameterModel(modelDoc);
assert.equal(model.groups.length, 2);
assert.deepEqual(model.groups.map((group) => group.sketchName), ['Эскиз 1', 'Эскиз 2']);
assert.deepEqual(model.groups[0].rows.map((row) => [row.label, row.type, row.unit]), [
  ['Ширина', 'horizontal', 'мм'], ['Высота', 'vertical', 'мм'],
]);
assert.deepEqual(model.groups[1].rows.map((row) => [row.label, row.typeLabel, row.unit, row.value]), [
  ['Диаметр', 'Диаметральный размер', 'мм', 12],
  ['Радиус', 'Радиальный размер', 'мм', 6],
  ['d5', 'Угловой размер', '°', 45],
]);
assert.equal(model.drivingCount, 5, 'non-driving dimension is not editable');
assert.equal(buildFusionParameterModel(createEmptyCadDocument('part')).groups.length, 0);
assert.equal(parameterLabel({ ...dims[4] }, 5), 'd5');

// Registry honesty: new parameters command implemented via the existing typed command; variables stay planned.
const definitions = commandRegistryJson.commands as CadUiCommandDefinition[];
const registryCommands = new Map(definitions.map((definition) => [definition.id, definition]));
assert.equal(registryCommands.get('part.parameters')?.status, 'implemented');
assert.equal(registryCommands.get('part.parameters')?.backendCommand, 'part.dimension.setValue');
assert.equal(registryCommands.get('part.variables')?.status, 'planned');
const handler = () => {};
const handlers = { parameters: handler } as unknown as M2CadUiActionHandlers;
const enabledActions = indexCadUiActions(createCadUiActions(definitions, createM2CadUiActionBindings(handlers, {
  canParameters: true, canUndo: false, canRedo: false, hasSketch: false, hasSketchEntitySelection: false,
  canToggleConstruction: false, canApplyOrientationConstraint: false, canApplyFixedConstraint: false,
  canApplyCoincidentConstraint: false, canApplyParallelConstraint: false, canApplyPerpendicularConstraint: false,
  canApplyTangentConstraint: false, canApplyConcentricConstraint: false, canApplyEqualConstraint: false,
  canApplySymmetryConstraint: false, canApplyPointOnCurveConstraint: false, canApplyLineDimension: false,
  canApplyDiameterDimension: false, canApplyRadiusDimension: false, canApplyAngularDimension: false,
  canExtrude: false, canCutExtrude: false, canFillet: false, canBox: false,
})));
assert.equal(enabledActions.get('part.parameters')?.enabled, true);
const disabledActions = indexCadUiActions(createCadUiActions(definitions, createM2CadUiActionBindings(handlers, {
  canParameters: false, parametersDisabledReason: 'Завершите текущую операцию',
  canUndo: false, canRedo: false, hasSketch: false, hasSketchEntitySelection: false,
  canToggleConstruction: false, canApplyOrientationConstraint: false, canApplyFixedConstraint: false,
  canApplyCoincidentConstraint: false, canApplyParallelConstraint: false, canApplyPerpendicularConstraint: false,
  canApplyTangentConstraint: false, canApplyConcentricConstraint: false, canApplyEqualConstraint: false,
  canApplySymmetryConstraint: false, canApplyPointOnCurveConstraint: false, canApplyLineDimension: false,
  canApplyDiameterDimension: false, canApplyRadiusDimension: false, canApplyAngularDimension: false,
  canExtrude: false, canCutExtrude: false, canFillet: false, canBox: false,
})));
assert.equal(disabledActions.get('part.parameters')?.enabled, false);
assert.equal(disabledActions.get('part.parameters')?.disabledReason, 'Завершите текущую операцию');

// Core-backed commit helper: one frame, undo/redo and rollback on rebuild failure.
{
  const { runtime, failNextRebuild } = makeRuntime();
  const app = new CadApplicationImpl(createEmptyCadDocument('part', { title: 'Commit' }), runtime);
  const { widthId } = await sketchWithRectangle(app);
  const beforeCountFrames = app.getState().canUndo;
  assert.equal(beforeCountFrames, true);
  const committed = await commitParameterValue(app, widthId, 80);
  assert.deepEqual(committed, { ok: true, changed: true });
  let part = app.getDocument() as CadPartDocument;
  assert.equal(part.dimensions.find((item) => item.id === widthId)?.value, 80);
  assert.equal((await commitParameterValue(app, widthId, 80)).changed, false, 'same value creates no history frame');
  await app.undo();
  part = app.getDocument() as CadPartDocument;
  assert.equal(part.dimensions.find((item) => item.id === widthId)?.value, 60);
  await app.redo();
  part = app.getDocument() as CadPartDocument;
  assert.equal(part.dimensions.find((item) => item.id === widthId)?.value, 80);

  const stable = serializeCadDocument(app.getDocument());
  for (const bad of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
    const rejected = await commitParameterValue(app, widthId, bad);
    assert.equal(rejected.ok, false);
    assert.equal(rejected.changed, false);
    assert.equal(serializeCadDocument(app.getDocument()), stable, `invalid ${String(bad)} must not change document`);
  }
  const canUndoBeforeFail = app.getState().canUndo;
  failNextRebuild();
  const failed = await commitParameterValue(app, widthId, 70);
  assert.equal(failed.ok, false);
  assert.equal(failed.rolledBack, true);
  assert.match(failed.error ?? '', /Перестроение не выполнено/);
  assert.equal(serializeCadDocument(app.getDocument()), stable, 'failed rebuild rolls back to prior document');
  assert.equal((app.getDocument() as CadPartDocument).dimensions.find((item) => item.id === widthId)?.value, 80);
  assert.equal(app.getState().canUndo, canUndoBeforeFail);
  app.dispose();
}

// Batch commit: local validation is all-or-nothing; core/rebuild failure keeps only already committed rows.
{
  const { runtime, failRebuildAfter } = makeRuntime();
  const app = new CadApplicationImpl(createEmptyCadDocument('part', { title: 'Batch' }), runtime);
  const { widthId, heightId } = await sketchWithRectangle(app);
  const beforeBatch = serializeCadDocument(app.getDocument());

  const invalidBatch = await commitParameterValues(app, [
    { dimensionId: widthId, value: 80 },
    { dimensionId: heightId, value: 0 },
  ]);
  assert.equal(invalidBatch.ok, false);
  assert.equal(invalidBatch.applied.length, 0, 'invalid batch must not apply any row');
  assert.equal(invalidBatch.failed?.edit.dimensionId, heightId);
  assert.match(invalidBatch.failed?.error ?? '', /больше 0/);
  assert.equal(serializeCadDocument(app.getDocument()), beforeBatch, 'invalid batch must not mutate the document');

  // First row rebuild succeeds, second row rebuild fails: explicit partial success keeps only row 1.
  failRebuildAfter(1);
  const partial = await commitParameterValues(app, [
    { dimensionId: widthId, value: 80 },
    { dimensionId: heightId, value: 50 },
  ]);
  assert.equal(partial.ok, false);
  assert.deepEqual(partial.applied, [{ dimensionId: widthId, value: 80 }]);
  assert.equal(partial.failed?.edit.dimensionId, heightId);
  assert.equal(partial.failed?.edit.value, 50);
  assert.match(partial.failed?.error ?? '', /Перестроение не выполнено/);
  let part = app.getDocument() as CadPartDocument;
  assert.equal(part.dimensions.find((item) => item.id === widthId)?.value, 80, 'first row stays committed');
  assert.equal(part.dimensions.find((item) => item.id === heightId)?.value, 40, 'failed row keeps prior value');
  assert.equal(
    parameterBatchError(partial.applied.length, 'Высота', partial.failed?.error ?? ''),
    'Применено размеров: 1, затем ошибка — Высота: Перестроение не выполнено',
  );
  assert.equal(parameterBatchError(0, 'Высота', 'Ошибка'), 'Высота: Ошибка');
  await app.undo();
  part = app.getDocument() as CadPartDocument;
  assert.equal(serializeCadDocument(part), beforeBatch, 'undo reverts the single committed batch row');
  await app.redo();

  const retried = await commitParameterValues(app, [
    { dimensionId: widthId, value: 80 },
    { dimensionId: heightId, value: 50 },
  ]);
  assert.equal(retried.ok, true);
  assert.deepEqual(retried.applied, [
    { dimensionId: widthId, value: 80 },
    { dimensionId: heightId, value: 50 },
  ]);
  part = app.getDocument() as CadPartDocument;
  assert.deepEqual(
    [widthId, heightId].map((id) => part.dimensions.find((item) => item.id === id)?.value),
    [80, 50],
    'retry commits both rows in order',
  );
  app.dispose();
}

// Store lifecycle: document replacement epoch/close, reset, owner-token cleanup and multiple sessions.
{
  const { runtime } = makeRuntime();
  const app = new CadApplicationImpl(createEmptyCadDocument('part', { title: 'Store' }), runtime);
  const { widthId } = await sketchWithRectangle(app);
  let notifications = 0;
  const unsubscribe = subscribeFusionParameters(() => { notifications += 1; });
  const unregister = registerFusionParametersApplication(app);
  const firstDoc = app.getDocument();
  assert.equal(getFusionParametersHostFor(firstDoc)?.open, false);
  assert.equal(openFusionParameters(firstDoc), true);
  assert.equal(getFusionParametersHostFor(firstDoc)?.open, true);
  assert.equal(openFusionParameters(null), false);
  const opened = getFusionParametersHostFor(firstDoc)!;
  assert.equal(opened.documentEpoch, 0);
  assert.equal((await commitParameterValue(app, widthId, 80)).ok, true);
  const afterCommit = getFusionParametersHostFor(app.getDocument())!;
  assert.equal(afterCommit.open, true, 'editing keeps the dialog open');
  assert.equal(afterCommit.documentEpoch, 0);
  assert.ok(afterCommit.revision > opened.revision);
  await app.undo();
  assert.equal(getFusionParametersHostFor(app.getDocument())?.open, true, 'undo within the same document keeps live dialog');
  await app.redo();
  assert.equal(getFusionParametersHostFor(app.getDocument())?.open, true);
  const replacement = createEmptyCadDocument('part', { title: 'Next' });
  await app.replaceDocument(replacement);
  const replacedHost = getFusionParametersHostFor(app.getDocument())!;
  assert.equal(replacedHost.open, false, 'document replacement closes the dialog');
  assert.equal(replacedHost.documentEpoch, 1, 'document replacement advances epoch');
  assert.equal(openFusionParameters(app.getDocument()), true);
  resetFusionParametersForDocument(app.getDocument());
  assert.equal(getFusionParametersHostFor(app.getDocument())?.open, false);

  // Owner-token cleanup: newer registration cleanup must not clear an older owner's session.
  const secondOwner = registerFusionParametersApplication(app);
  assert.equal(openFusionParameters(app.getDocument()), true);
  secondOwner();
  assert.equal(getFusionParametersHostFor(app.getDocument())?.open, true, 'older owner keeps session');
  secondOwner(); // idempotent stale cleanup
  assert.equal(getFusionParametersHostFor(app.getDocument())?.open, true);
  unregister();
  assert.equal(getFusionParametersHostFor(app.getDocument()), null, 'last owner cleanup removes session');

  // Independent application sessions never share dialog state.
  const other = new CadApplicationImpl(createEmptyCadDocument('part', { title: 'Other' }), makeRuntime().runtime);
  const unregisterOther = registerFusionParametersApplication(other);
  assert.equal(openFusionParameters(other.getDocument()), true);
  const again = registerFusionParametersApplication(app);
  assert.equal(openFusionParameters(app.getDocument()), true);
  assert.equal(closeFusionParameters(app.getDocument()), true);
  assert.equal(getFusionParametersHostFor(app.getDocument())?.open, false);
  assert.equal(getFusionParametersHostFor(other.getDocument())?.open, true, 'closing one session leaves the other open');
  unregisterOther();
  assert.equal(getFusionParametersHostFor(other.getDocument()), null);
  again();
  unsubscribe();
  assert.ok(notifications > 5, 'store notifies subscribers on lifecycle changes');

  const drawing = new CadApplicationImpl(createEmptyCadDocument('drawing', { title: 'Drawing' }), makeRuntime().runtime);
  const unregisterDrawing = registerFusionParametersApplication(drawing);
  assert.equal(openFusionParameters(drawing.getDocument()), false, 'parameters dialog is Part-only');
  unregisterDrawing();
  app.dispose();
  other.dispose();
  drawing.dispose();
}

// Round-trip validity of a parsed saved document stays explicit.
{
  const { runtime } = makeRuntime();
  const app = new CadApplicationImpl(createEmptyCadDocument('part', { title: 'Roundtrip' }), runtime);
  const { widthId } = await sketchWithRectangle(app);
  assert.equal((await commitParameterValue(app, widthId, 80)).ok, true);
  const restored = parseCadDocument(serializeCadDocument(app.getDocument())) as CadPartDocument;
  assert.equal(restored.dimensions.find((item) => item.id === widthId)?.value, 80);
  app.dispose();
}

console.log('Fusion Parameters helpers PASS (labels/units/validation, core single/batch commit semantics, lifecycle store, registry honesty)');
