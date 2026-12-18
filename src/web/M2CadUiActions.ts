import type { CadUiActionBinding, CadUiActionBindings } from './CadUiAction';
import type { ShortcutActionId } from './ShortcutRegistry';
import type { M2CadUiActionHandlers, M2CadUiActionState } from './M2CadUiActionTypes';

export type { M2CadUiActionHandlers, M2CadUiActionState } from './M2CadUiActionTypes';

function binding(
  execute: () => void | Promise<void>,
  enabled = true,
  disabledReason?: string,
  checked?: boolean,
): CadUiActionBinding {
  return checked === undefined
    ? { execute, enabled, disabledReason }
    : { execute, enabled, disabledReason, checked };
}

/** Permanent execution/enablement bindings shared by desktop, mobile and search. */
export function createM2CadUiActionBindings(
  handlers: M2CadUiActionHandlers,
  state: M2CadUiActionState,
): CadUiActionBindings {
  const lineConstraintReason = state.canApplyOrientationConstraint ? undefined : 'Выберите отрезок эскиза';
  const fixedConstraintReason = state.canApplyFixedConstraint ? undefined : 'Выберите незакреплённый отрезок эскиза';
  const pairConstraintReason = 'Создайте два отрезка эскиза';
  const tangentConstraintReason = 'Создайте отрезок и окружность эскиза';
  const lineDimensionReason = state.canApplyLineDimension ? undefined : 'Выберите отрезок эскиза';
  const diameterDimensionReason = state.canApplyDiameterDimension ? undefined : 'Выберите окружность эскиза';
  const radiusDimensionReason = state.canApplyRadiusDimension ? undefined : 'Выберите окружность или дугу эскиза';
  const angularDimensionReason = state.canApplyAngularDimension ? undefined : 'Создайте два отрезка эскиза';
  return {
    'system.new': binding(handlers.newDocument),
    'system.open': binding(handlers.open),
    'system.save': binding(handlers.save),
    'system.undo': binding(handlers.undo, state.canUndo, 'Нечего отменять'),
    'system.redo': binding(handlers.redo, state.canRedo, 'Нечего повторять'),
    'system.rebuild': binding(handlers.rebuild),

    'part.sketch.create': binding(handlers.createSketch),
    'sketch.line': binding(handlers.line, state.hasSketch, 'Сначала создайте эскиз'),
    'sketch.rectangle': binding(handlers.rectangle, state.hasSketch, 'Сначала создайте эскиз'),
    'sketch.circle': binding(handlers.circle, state.hasSketch, 'Сначала создайте эскиз'),
    'sketch.arc': binding(handlers.arc, state.hasSketch, 'Сначала создайте эскиз'),
    'sketch.trim': handlers.trimSketch
      ? binding(handlers.trimSketch, !!state.canTrimSketch, state.trimDisabledReason ?? 'Обрезка недоступна', !!state.trimActive)
      : binding(() => {}, false, state.trimDisabledReason ?? 'Обрезка недоступна'),
    'sketch.extend': handlers.extendSketch
      ? binding(handlers.extendSketch, !!state.canExtendSketch, state.extendDisabledReason ?? 'Продление недоступно', !!state.extendActive)
      : binding(() => {}, false, state.extendDisabledReason ?? 'Продление недоступно'),
    'sketch.offset': handlers.offset
      ? binding(handlers.offset, !!state.canOffsetSketch, state.offsetDisabledReason)
      : binding(() => {}, false, state.offsetDisabledReason ?? 'Смещение недоступно'),
    'sketch.fillet': handlers.filletSketch
      ? binding(handlers.filletSketch, !!state.canFilletSketch, state.filletDisabledReason ?? 'Скругление недоступно', !!state.filletActive)
      : binding(() => {}, false, state.filletDisabledReason ?? 'Скругление недоступно'),
    'sketch.entity.delete': binding(handlers.deleteSketchEntity, state.hasSketchEntitySelection, 'Выберите элемент эскиза'),
    'sketch.construction': binding(handlers.constructionToggle, state.canToggleConstruction, 'Select a Sketch Line'),
    'constraint.horizontal': binding(handlers.horizontalConstraint, state.canApplyOrientationConstraint, lineConstraintReason),
    'constraint.vertical': binding(handlers.verticalConstraint, state.canApplyOrientationConstraint, lineConstraintReason),
    'constraint.fixed': binding(handlers.fixedConstraint, state.canApplyFixedConstraint, fixedConstraintReason),
    'constraint.coincident': binding(handlers.coincidentConstraint, state.canApplyCoincidentConstraint, pairConstraintReason),
    'constraint.parallel': binding(handlers.parallelConstraint, state.canApplyParallelConstraint, pairConstraintReason),
    'constraint.perpendicular': binding(handlers.perpendicularConstraint, state.canApplyPerpendicularConstraint, pairConstraintReason),
    'constraint.tangent': binding(handlers.tangentConstraint, state.canApplyTangentConstraint, tangentConstraintReason),
    'constraint.concentric': binding(handlers.concentricConstraint, state.canApplyConcentricConstraint, 'Создайте две окружности эскиза'),
    'constraint.equal': binding(handlers.equalConstraint, state.canApplyEqualConstraint, pairConstraintReason),
    'constraint.symmetric': binding(handlers.symmetricConstraint, state.canApplySymmetryConstraint, 'Создайте три отрезка эскиза'),
    'constraint.pointOnCurve': binding(handlers.pointOnCurveConstraint, state.canApplyPointOnCurveConstraint, pairConstraintReason),
    'dimension.linear': binding(handlers.linearDimension, state.canApplyLineDimension, lineDimensionReason),
    'dimension.horizontal': binding(handlers.horizontalDimension, state.canApplyLineDimension, lineDimensionReason),
    'dimension.vertical': binding(handlers.verticalDimension, state.canApplyLineDimension, lineDimensionReason),
    'dimension.diameter': binding(handlers.diameterDimension, state.canApplyDiameterDimension, diameterDimensionReason),
    'dimension.radius': binding(handlers.radiusDimension, state.canApplyRadiusDimension, radiusDimensionReason),
    'dimension.angular': binding(handlers.angularDimension, state.canApplyAngularDimension, angularDimensionReason),
    'sketch.finish': binding(handlers.finishSketch, state.hasSketch, 'Сначала создайте эскиз'),
    'part.extrude': binding(handlers.extrude, state.canExtrude, state.extrudeDisabledReason ?? 'Завершите эскиз с замкнутым контуром'),
    'part.cutExtrude': binding(handlers.cutExtrude, state.canCutExtrude, state.cutExtrudeDisabledReason ?? 'Создайте и завершите эскиз выреза'),
    'part.revolve': handlers.revolve
      ? binding(handlers.revolve, state.canRevolve ?? false, state.revolveDisabledReason ?? 'Элемент вращения недоступен')
      : undefined,
    'part.cutRevolve': handlers.cutRevolve
      ? binding(handlers.cutRevolve, state.canCutRevolve ?? false, state.cutRevolveDisabledReason ?? 'Вырезание вращением недоступно')
      : undefined,
    'part.fillet': binding(handlers.fillet, state.canFillet, 'Сначала постройте сквозной вырез'),
    'part.chamfer': binding(handlers.chamfer, state.canChamfer, state.chamferDisabledReason ?? 'Фаска недоступна'),
    'part.measure': binding(handlers.measure),
    'part.parameters': handlers.parameters
      ? binding(handlers.parameters, state.canParameters ?? true, state.parametersDisabledReason ?? 'Параметры недоступны')
      : undefined,
    'part.box': binding(handlers.box, state.canBox, state.boxDisabledReason ?? 'Брусок недоступен'),
    'part.shell': handlers.shell
      ? binding(handlers.shell, !!state.canShell, state.shellDisabledReason ?? 'Оболочка недоступна')
      : undefined,
    'part.hole.simple': handlers.holeSimple
      ? binding(handlers.holeSimple, state.canHoleWizard ?? false, state.holeWizardDisabledReason ?? 'Мастер отверстий недоступен')
      : undefined,
    'part.hole.counterbore': handlers.holeCounterbore
      ? binding(handlers.holeCounterbore, state.canHoleWizard ?? false, state.holeWizardDisabledReason ?? 'Мастер отверстий недоступен')
      : undefined,
    'part.hole.countersink': handlers.holeCountersink
      ? binding(handlers.holeCountersink, state.canHoleWizard ?? false, state.holeWizardDisabledReason ?? 'Мастер отверстий недоступен')
      : undefined,

    'view.fit': binding(handlers.fit),
    'view.front': binding(handlers.front),
    'view.back': binding(handlers.back),
    'view.top': binding(handlers.top),
    'view.bottom': binding(handlers.bottom),
    'view.left': binding(handlers.left),
    'view.right': binding(handlers.right),
    'view.iso': binding(handlers.isometric),
  };
}

const SHORTCUT_TO_COMMAND_ACTION: Partial<Record<ShortcutActionId, string>> = {
  'system.save': 'system.save',
  'system.undo': 'system.undo',
  'system.redo': 'system.redo',
  'system.rebuild': 'system.rebuild',
  'view.fit': 'view.fit',
  'view.iso': 'view.iso',
  'view.front': 'view.front',
  'view.top': 'view.top',
  'view.left': 'view.left',
};

/** Returns a shared CadUiAction id only for shortcuts that are real commands. */
export function cadUiActionIdForShortcut(action: ShortcutActionId): string | null {
  return SHORTCUT_TO_COMMAND_ACTION[action] ?? null;
}
