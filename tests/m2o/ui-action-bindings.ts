import assert from 'node:assert/strict';
import commandRegistryJson from '../../spec/ui/command-registry.v1.json';
import {
  createCadUiActions,
  executeCadUiAction,
  indexCadUiActions,
  type CadUiCommandDefinition,
} from '../../src/web/CadUiAction';
import {
  cadUiActionIdForShortcut,
  createM2CadUiActionBindings,
  type M2CadUiActionHandlers,
} from '../../src/web/M2CadUiActions';

const calls: string[] = [];
const call = (id: string) => () => { calls.push(id); };
const handlers: M2CadUiActionHandlers = {
  newDocument: call('newDocument'),
  open: call('open'),
  save: call('save'),
  undo: call('undo'),
  redo: call('redo'),
  rebuild: call('rebuild'),
  createSketch: call('createSketch'),
  line: call('line'),
  rectangle: call('rectangle'),
  circle: call('circle'),
  arc: call('arc'),
  deleteSketchEntity: call('deleteSketchEntity'),
  constructionToggle: call('constructionToggle'),
  horizontalConstraint: call('horizontalConstraint'),
  verticalConstraint: call('verticalConstraint'),
  fixedConstraint: call('fixedConstraint'),
  coincidentConstraint: call('coincidentConstraint'),
  parallelConstraint: call('parallelConstraint'),
  perpendicularConstraint: call('perpendicularConstraint'),
  tangentConstraint: call('tangentConstraint'),
  concentricConstraint: call('concentricConstraint'),
  equalConstraint: call('equalConstraint'),
  symmetricConstraint: call('symmetricConstraint'),
  pointOnCurveConstraint: call('pointOnCurveConstraint'),
  linearDimension: call('linearDimension'),
  horizontalDimension: call('horizontalDimension'),
  verticalDimension: call('verticalDimension'),
  diameterDimension: call('diameterDimension'),
  radiusDimension: call('radiusDimension'),
  angularDimension: call('angularDimension'),
  finishSketch: call('finishSketch'),
  extrude: call('extrude'),
  cutExtrude: call('cutExtrude'),
  revolve: call('revolve'),
  cutRevolve: call('cutRevolve'),
  fillet: call('fillet'),
  chamfer: call('chamfer'),
  measure: call('measure'),
  measureEdge: call('measureEdge'),
  measureArea: call('measureArea'),
  box: call('box'),
  shell: call('shell'),
  fit: call('fit'),
  front: call('front'),
  back: call('back'),
  top: call('top'),
  bottom: call('bottom'),
  left: call('left'),
  right: call('right'),
  isometric: call('isometric'),
};

const definitions = commandRegistryJson.commands as CadUiCommandDefinition[];
const bindings = createM2CadUiActionBindings(handlers, {
  canUndo: false,
  canRedo: true,
  hasSketch: true,
  hasSketchEntitySelection: true,
  canToggleConstruction: true,
  canApplyOrientationConstraint: true,
  canApplyFixedConstraint: true,
  canApplyCoincidentConstraint: true,
  canApplyParallelConstraint: true,
  canApplyPerpendicularConstraint: true,
  canApplyTangentConstraint: true,
  canApplyConcentricConstraint: true,
  canApplyEqualConstraint: true,
  canApplySymmetryConstraint: true,
  canApplyPointOnCurveConstraint: true,
  canApplyLineDimension: true,
  canApplyDiameterDimension: true,
  canApplyRadiusDimension: true,
  canApplyAngularDimension: true,
  canExtrude: false,
  canCutExtrude: true,
  canRevolve: true,
  canCutRevolve: true,
  canFillet: false,
  canChamfer: true,
  canMeasureEdge: true,
  canMeasureArea: true,
  canBox: true,
  canShell: true,
});
const actions = indexCadUiActions(createCadUiActions(definitions, bindings));

assert.equal(actions.get('system.new')?.enabled, true);
assert.equal(actions.get('system.undo')?.enabled, false);
assert.equal(actions.get('system.undo')?.disabledReason, 'Нечего отменять');
assert.equal(actions.get('system.redo')?.enabled, true);
assert.equal(actions.get('sketch.rectangle')?.enabled, true);
assert.equal(actions.get('sketch.construction')?.enabled, true);
assert.equal(actions.get('constraint.horizontal')?.enabled, true);
assert.equal(actions.get('constraint.vertical')?.enabled, true);
assert.equal(actions.get('constraint.fixed')?.enabled, true);
assert.equal(actions.get('constraint.coincident')?.enabled, true);
assert.equal(actions.get('constraint.parallel')?.enabled, true);
assert.equal(actions.get('constraint.perpendicular')?.enabled, true);
assert.equal(actions.get('constraint.tangent')?.enabled, true);
assert.equal(actions.get('constraint.concentric')?.enabled, true);
assert.equal(actions.get('constraint.equal')?.enabled, true);
assert.equal(actions.get('constraint.symmetric')?.enabled, true);
assert.equal(actions.get('constraint.pointOnCurve')?.enabled, true);
assert.equal(actions.get('dimension.linear')?.enabled, true);
assert.equal(actions.get('dimension.horizontal')?.enabled, true);
assert.equal(actions.get('dimension.vertical')?.enabled, true);
assert.equal(actions.get('dimension.diameter')?.enabled, true);
assert.equal(actions.get('dimension.radius')?.enabled, true);
assert.equal(actions.get('dimension.angular')?.enabled, true);
assert.equal(actions.get('part.extrude')?.enabled, false);
assert.equal(actions.get('part.cutExtrude')?.enabled, true);
assert.equal(actions.get('part.revolve')?.enabled, true);
assert.equal(actions.get('part.cutRevolve')?.enabled, true);
assert.equal(actions.get('part.fillet')?.enabled, false);
assert.equal(actions.get('part.chamfer')?.enabled, true);
assert.equal(actions.get('part.measure')?.enabled, true);
assert.equal(actions.get('part.measureEdge')?.enabled, true);
assert.equal(actions.get('part.measureArea')?.enabled, true);
assert.equal(actions.get('part.box')?.enabled, true);
assert.equal(actions.get('part.shell')?.enabled, true);

assert.equal(await executeCadUiAction(actions.get('system.new')!), true);
assert.equal(await executeCadUiAction(actions.get('system.redo')!), true);
assert.equal(await executeCadUiAction(actions.get('sketch.construction')!), true);
assert.equal(await executeCadUiAction(actions.get('constraint.horizontal')!), true);
assert.equal(await executeCadUiAction(actions.get('constraint.vertical')!), true);
assert.equal(await executeCadUiAction(actions.get('constraint.fixed')!), true);
assert.equal(await executeCadUiAction(actions.get('constraint.coincident')!), true);
assert.equal(await executeCadUiAction(actions.get('constraint.parallel')!), true);
assert.equal(await executeCadUiAction(actions.get('constraint.perpendicular')!), true);
assert.equal(await executeCadUiAction(actions.get('constraint.tangent')!), true);
assert.equal(await executeCadUiAction(actions.get('constraint.concentric')!), true);
assert.equal(await executeCadUiAction(actions.get('constraint.equal')!), true);
assert.equal(await executeCadUiAction(actions.get('constraint.symmetric')!), true);
assert.equal(await executeCadUiAction(actions.get('constraint.pointOnCurve')!), true);
assert.equal(await executeCadUiAction(actions.get('dimension.linear')!), true);
assert.equal(await executeCadUiAction(actions.get('dimension.horizontal')!), true);
assert.equal(await executeCadUiAction(actions.get('dimension.vertical')!), true);
assert.equal(await executeCadUiAction(actions.get('dimension.diameter')!), true);
assert.equal(await executeCadUiAction(actions.get('dimension.radius')!), true);
assert.equal(await executeCadUiAction(actions.get('dimension.angular')!), true);
assert.equal(await executeCadUiAction(actions.get('part.cutExtrude')!), true);
assert.equal(await executeCadUiAction(actions.get('part.revolve')!), true);
assert.equal(await executeCadUiAction(actions.get('part.cutRevolve')!), true);
assert.equal(await executeCadUiAction(actions.get('part.chamfer')!), true);
assert.equal(await executeCadUiAction(actions.get('part.measure')!), true);
assert.equal(await executeCadUiAction(actions.get('part.measureEdge')!), true);
assert.equal(await executeCadUiAction(actions.get('part.measureArea')!), true);
assert.equal(await executeCadUiAction(actions.get('part.box')!), true);
assert.equal(await executeCadUiAction(actions.get('part.shell')!), true);
assert.equal(await executeCadUiAction(actions.get('part.extrude')!), false);
assert.deepEqual(calls, ['newDocument', 'redo', 'constructionToggle', 'horizontalConstraint', 'verticalConstraint', 'fixedConstraint', 'coincidentConstraint', 'parallelConstraint', 'perpendicularConstraint', 'tangentConstraint', 'concentricConstraint', 'equalConstraint', 'symmetricConstraint', 'pointOnCurveConstraint', 'linearDimension', 'horizontalDimension', 'verticalDimension', 'diameterDimension', 'radiusDimension', 'angularDimension', 'cutExtrude', 'revolve', 'cutRevolve', 'chamfer', 'measure', 'measureEdge', 'measureArea', 'box', 'shell']);

const disabledConstraints = indexCadUiActions(createCadUiActions(definitions, createM2CadUiActionBindings(handlers, {
  canUndo: false,
  canRedo: false,
  hasSketch: true,
  hasSketchEntitySelection: false,
  canToggleConstruction: false,
  canApplyOrientationConstraint: false,
  canApplyFixedConstraint: false,
  canApplyCoincidentConstraint: false,
  canApplyParallelConstraint: false,
  canApplyPerpendicularConstraint: false,
  canApplyTangentConstraint: false,
  canApplyConcentricConstraint: false,
  canApplyEqualConstraint: false,
  canApplySymmetryConstraint: false,
  canApplyPointOnCurveConstraint: false,
  canApplyLineDimension: false,
  canApplyDiameterDimension: false,
  canApplyRadiusDimension: false,
  canApplyAngularDimension: false,
  canExtrude: false,
  canCutExtrude: false,
  canRevolve: false,
  revolveDisabledReason: 'revolve disabled',
  canCutRevolve: false,
  cutRevolveDisabledReason: 'cut revolve disabled',
  canFillet: false,
  canChamfer: false,
  chamferDisabledReason: 'Сначала постройте тело',
  canMeasureEdge: false,
  measureEdgeDisabledReason: 'Сначала постройте тело',
  canMeasureArea: false,
  measureAreaDisabledReason: 'Завершите текущую операцию',
  canBox: false,
  boxDisabledReason: 'Завершите текущую операцию',
  canShell: false,
  shellDisabledReason: 'Завершите текущую операцию',
})));
assert.equal(disabledConstraints.get('part.measure')?.enabled, true);
assert.equal(disabledConstraints.get('part.revolve')?.enabled, false);
assert.equal(disabledConstraints.get('part.revolve')?.disabledReason, 'revolve disabled');
assert.equal(disabledConstraints.get('part.cutRevolve')?.enabled, false);
assert.equal(disabledConstraints.get('part.cutRevolve')?.disabledReason, 'cut revolve disabled');
assert.equal(disabledConstraints.get('part.chamfer')?.enabled, false);
assert.equal(disabledConstraints.get('part.chamfer')?.disabledReason, 'Сначала постройте тело');
assert.equal(disabledConstraints.get('part.measureEdge')?.enabled, false);
assert.equal(disabledConstraints.get('part.measureEdge')?.disabledReason, 'Сначала постройте тело');
assert.equal(disabledConstraints.get('part.measureArea')?.enabled, false);
assert.equal(disabledConstraints.get('part.measureArea')?.disabledReason, 'Завершите текущую операцию');
assert.equal(disabledConstraints.get('part.box')?.enabled, false);
assert.equal(disabledConstraints.get('part.box')?.disabledReason, 'Завершите текущую операцию');
assert.equal(disabledConstraints.get('part.shell')?.enabled, false);
assert.equal(disabledConstraints.get('part.shell')?.disabledReason, 'Завершите текущую операцию');
assert.equal(disabledConstraints.get('sketch.construction')?.enabled, false);
assert.equal(disabledConstraints.get('constraint.horizontal')?.enabled, false);
assert.equal(disabledConstraints.get('constraint.horizontal')?.disabledReason, 'Выберите отрезок эскиза');
assert.equal(disabledConstraints.get('constraint.vertical')?.enabled, false);
assert.equal(disabledConstraints.get('constraint.fixed')?.enabled, false);
assert.equal(disabledConstraints.get('constraint.fixed')?.disabledReason, 'Выберите незакреплённый отрезок эскиза');
assert.equal(disabledConstraints.get('constraint.coincident')?.enabled, false);
assert.equal(disabledConstraints.get('constraint.coincident')?.disabledReason, 'Создайте два отрезка эскиза');
assert.equal(disabledConstraints.get('constraint.parallel')?.enabled, false);
assert.equal(disabledConstraints.get('constraint.parallel')?.disabledReason, 'Создайте два отрезка эскиза');
assert.equal(disabledConstraints.get('constraint.perpendicular')?.enabled, false);
assert.equal(disabledConstraints.get('constraint.perpendicular')?.disabledReason, 'Создайте два отрезка эскиза');
assert.equal(disabledConstraints.get('constraint.tangent')?.enabled, false);
assert.equal(disabledConstraints.get('constraint.tangent')?.disabledReason, 'Создайте отрезок и окружность эскиза');
assert.equal(disabledConstraints.get('constraint.concentric')?.enabled, false);
assert.equal(disabledConstraints.get('constraint.equal')?.enabled, false);
assert.equal(disabledConstraints.get('constraint.equal')?.disabledReason, disabledConstraints.get('constraint.parallel')?.disabledReason);
assert.equal(disabledConstraints.get('constraint.symmetric')?.enabled, false);
assert.equal(disabledConstraints.get('constraint.symmetric')?.disabledReason, 'Создайте три отрезка эскиза');
assert.equal(disabledConstraints.get('constraint.pointOnCurve')?.enabled, false);
assert.equal(disabledConstraints.get('constraint.pointOnCurve')?.disabledReason, 'Создайте два отрезка эскиза');
assert.equal(disabledConstraints.get('dimension.linear')?.enabled, false);
assert.equal(disabledConstraints.get('dimension.linear')?.disabledReason, 'Выберите отрезок эскиза');
assert.equal(disabledConstraints.get('dimension.horizontal')?.enabled, false);
assert.equal(disabledConstraints.get('dimension.horizontal')?.disabledReason, 'Выберите отрезок эскиза');
assert.equal(disabledConstraints.get('dimension.vertical')?.enabled, false);
assert.equal(disabledConstraints.get('dimension.vertical')?.disabledReason, 'Выберите отрезок эскиза');
assert.equal(disabledConstraints.get('dimension.diameter')?.enabled, false);
assert.equal(disabledConstraints.get('dimension.diameter')?.disabledReason, 'Выберите окружность эскиза');
assert.equal(disabledConstraints.get('dimension.radius')?.enabled, false);
assert.equal(disabledConstraints.get('dimension.radius')?.disabledReason, 'Выберите окружность или дугу эскиза');
assert.equal(disabledConstraints.get('dimension.angular')?.enabled, false);
assert.equal(disabledConstraints.get('dimension.angular')?.disabledReason, 'Создайте два отрезка эскиза');

assert.equal(cadUiActionIdForShortcut('system.save'), 'system.save');
assert.equal(cadUiActionIdForShortcut('system.rebuild'), 'system.rebuild');
assert.equal(cadUiActionIdForShortcut('view.fit'), 'view.fit');
assert.equal(cadUiActionIdForShortcut('interaction.cancel'), null);
assert.equal(cadUiActionIdForShortcut('interaction.commit'), null);
assert.equal(cadUiActionIdForShortcut('view.zoomIn'), null);

console.log('M2O O4 M2 action bindings PASS (shared enablement/execution + H/V/Fixed/Coincident/Parallel/Perpendicular/Tangent/Concentric actions + shortcut command mapping)');
