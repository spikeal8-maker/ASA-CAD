import { useEffect, useSyncExternalStore } from 'react';
import type { CadUiActionExecutor } from './CadUiAction';
import { fusionMeasurePanel } from './fusion/FusionMeasureState';
import { boxAdditiveAvailability } from '../application/commands/BoxFeature';
import { closeFusionBox, openFusionBox } from './fusion/FusionBox';
import { closeFusionOffset, getFusionOffsetStateFor, openFusionOffset, subscribeFusionOffset } from './fusion/FusionOffset';
import { closeFusionParameters, openFusionParameters } from './fusion/FusionParametersStore';
import {
  closeFusionTrimExtend, getFusionTrimExtendStateFor, hasTrimExtendEligibleEntity,
  subscribeFusionTrimExtend, syncFusionTrimExtendContext, toggleFusionTrimExtend,
} from './fusion/FusionTrimExtend';
import { holeWizard } from './fusion/HoleWizard';
import { useEditorMode } from './EditorMode';
import { useM2CadUiActions } from './useM2CadUiActions';
import type { usePartSketchWorkspace } from './usePartSketchWorkspace';

type PartSketchWorkspace = ReturnType<typeof usePartSketchWorkspace>;
type ResultExecutor = () => unknown | Promise<unknown>;

const ignoreResult = (executor: ResultExecutor): CadUiActionExecutor => async () => {
  await executor();
};

export interface PartCadUiActionCatalogOptions {
  workspace: PartSketchWorkspace;
  canUndo: boolean;
  canRedo: boolean;
  newDocument: CadUiActionExecutor;
  open: CadUiActionExecutor;
  save: () => void | Promise<boolean | void>;
  undo: CadUiActionExecutor;
  redo: CadUiActionExecutor;
  rebuild: CadUiActionExecutor;
  horizontalConstraint: ResultExecutor;
  verticalConstraint: ResultExecutor;
  fixedConstraint: ResultExecutor;
  concentricConstraint: ResultExecutor;
  equalConstraint: ResultExecutor;
  symmetricConstraint: ResultExecutor;
  pointOnCurveConstraint: ResultExecutor;
  requestView(label: string): void;
}

/** App-level wiring for the one shared desktop/mobile/search CadUiAction catalog. */
export function usePartCadUiActionCatalog(options: PartCadUiActionCatalogOptions) {
  const {
    workspace, canUndo, canRedo, newDocument, open, save, undo, redo, rebuild,
    horizontalConstraint, verticalConstraint, fixedConstraint,
    concentricConstraint, equalConstraint, symmetricConstraint, pointOnCurveConstraint,
    requestView,
  } = options;
  const editorMode = useEditorMode();
  const holeState = useSyncExternalStore(holeWizard.subscribe, holeWizard.snapshot);
  const canHoleWizard = editorMode === 'fusion' && holeState.eligible && holeState.stage === 'idle' && !workspace.activeCommand;
  const holeWizardDisabledReason = editorMode !== 'fusion' ? 'Мастер отверстий доступен в оболочке Fusion'
    : !holeState.eligible ? holeState.disabledReason
    : workspace.activeCommand ? 'Завершите текущую операцию' : undefined;
  const additiveBox = workspace.part ? boxAdditiveAvailability(workspace.part) : null;
  const boxDisabledReason = !workspace.part ? 'Брусок доступен только для детали'
    : additiveBox && !additiveBox.enabled ? additiveBox.reason
    : workspace.activeWorkspace === 'sketch' || workspace.sketch ? 'Завершите редактирование эскиза'
    : workspace.activeCommand ? 'Завершите текущую операцию' : undefined;
  const trimExtendState = useSyncExternalStore(
    subscribeFusionTrimExtend,
    () => getFusionTrimExtendStateFor(workspace.part ?? null),
    () => getFusionTrimExtendStateFor(workspace.part ?? null),
  );
  useEffect(() => {
    syncFusionTrimExtendContext(workspace.part ?? null, {
      workspace: workspace.activeWorkspace,
      activeSketchId: workspace.activeSketchId,
      activeCommand: workspace.activeCommand,
    });
  }, [workspace.part, workspace.activeWorkspace, workspace.activeSketchId, workspace.activeCommand]);
  const trimDisabledReason = editorMode !== 'fusion' ? 'Обрезка доступна в оболочке Fusion'
    : !workspace.sketch ? 'Сначала создайте эскиз'
    : workspace.activeCommand ? 'Завершите текущую операцию'
    : !hasTrimExtendEligibleEntity(workspace.sketch, 'trim') ? 'Создайте отрезок, окружность или дугу эскиза'
    : undefined;
  const extendDisabledReason = editorMode !== 'fusion' ? 'Продление доступно в оболочке Fusion'
    : !workspace.sketch ? 'Сначала создайте эскиз'
    : workspace.activeCommand ? 'Завершите текущую операцию'
    : !hasTrimExtendEligibleEntity(workspace.sketch, 'extend') ? 'Создайте отрезок или дугу эскиза'
    : undefined;
  const offsetState = useSyncExternalStore(
    subscribeFusionOffset,
    () => getFusionOffsetStateFor(workspace.part ?? null),
    () => getFusionOffsetStateFor(workspace.part ?? null),
  );
  const selectedSketchEntity = workspace.sketch?.entities.find(
    entity => entity.id === workspace.selectedSketchEntityId,
  ) ?? null;
  const offsetEntitySupported = selectedSketchEntity?.type === 'line'
    || selectedSketchEntity?.type === 'circle' || selectedSketchEntity?.type === 'arc';
  const offsetDisabledReason = editorMode !== 'fusion' ? 'Смещение доступно в оболочке Fusion'
    : !workspace.sketch ? 'Сначала создайте эскиз'
    : workspace.activeCommand ? 'Завершите текущую операцию'
    : !workspace.selectedSketchEntityId ? 'Выберите отрезок, окружность или дугу эскиза'
    : !offsetEntitySupported ? 'Смещение поддерживается только для отрезков, окружностей и дуг'
    : offsetState.open ? 'Смещение уже открыто'
    : undefined;
  const dismissBox = () => closeFusionBox(workspace.part ?? undefined);
  const dismissOffset = () => closeFusionOffset(workspace.part ?? null);
  const dismissParameters = () => closeFusionParameters(workspace.part ?? undefined);
  const dismissTrimExtend = () => closeFusionTrimExtend(workspace.part ?? undefined);
  const parametersDisabledReason = editorMode !== 'fusion' ? 'Параметры доступны в оболочке Fusion'
    : !workspace.part ? 'Параметры доступны только для детали'
    : holeState.stage !== 'idle' ? 'Завершите мастер отверстий'
    : workspace.activeCommand ? 'Завершите текущую операцию' : undefined;
  const closing = <A extends unknown[], R>(fn: (...args: A) => R) => (...args: A): R => {
    dismissTrimExtend();
    return fn(...args);
  };
  const toggleTrimExtend = (tool: 'trim' | 'extend') => {
    if (!workspace.activeSketchId || workspace.activeCommand) return;
    dismissParameters();
    dismissOffset();
    if (fusionMeasurePanel.isOpen()) fusionMeasurePanel.close();
    toggleFusionTrimExtend(tool, workspace.activeSketchId);
  };
  return useM2CadUiActions({
    newDocument: async () => { dismissBox(); dismissParameters(); dismissTrimExtend(); await newDocument(); },
    open: async () => { dismissBox(); dismissParameters(); dismissTrimExtend(); await open(); },
    save: ignoreResult(save), undo, redo, rebuild,
    createSketch: closing(workspace.beginCreateSketch),
    line: closing(workspace.beginLine),
    rectangle: closing(workspace.beginRectangle),
    circle: closing(workspace.beginCircle),
    arc: closing(workspace.beginArc),
    trimSketch: () => toggleTrimExtend('trim'),
    extendSketch: () => toggleTrimExtend('extend'),
    offset: () => {
      dismissTrimExtend();
      if (workspace.activeSketchId && workspace.selectedSketchEntityId) {
        dismissParameters();
        if (fusionMeasurePanel.isOpen()) fusionMeasurePanel.close();
        openFusionOffset(workspace.activeSketchId, workspace.selectedSketchEntityId);
      }
    },
    deleteSketchEntity: ignoreResult(closing(workspace.deleteSelectedSketchEntity)),
    constructionToggle: ignoreResult(closing(workspace.toggleSelectedConstruction)),
    horizontalConstraint: ignoreResult(closing(horizontalConstraint)),
    verticalConstraint: ignoreResult(closing(verticalConstraint)),
    fixedConstraint: ignoreResult(closing(fixedConstraint)),
    coincidentConstraint: ignoreResult(closing(workspace.beginCoincidentConstraint)),
    parallelConstraint: ignoreResult(closing(workspace.beginParallelConstraint)),
    perpendicularConstraint: ignoreResult(closing(workspace.beginPerpendicularConstraint)),
    tangentConstraint: ignoreResult(closing(workspace.beginTangentConstraint)),
    concentricConstraint: ignoreResult(closing(concentricConstraint)),
    equalConstraint: ignoreResult(closing(equalConstraint)),
    symmetricConstraint: ignoreResult(closing(symmetricConstraint)),
    pointOnCurveConstraint: ignoreResult(closing(pointOnCurveConstraint)),
    linearDimension: ignoreResult(closing(workspace.beginLinearDimension)),
    horizontalDimension: ignoreResult(closing(workspace.beginHorizontalDimension)),
    verticalDimension: ignoreResult(closing(workspace.beginVerticalDimension)),
    diameterDimension: ignoreResult(closing(workspace.beginDiameterDimension)),
    radiusDimension: ignoreResult(closing(workspace.beginRadiusDimension)),
    angularDimension: ignoreResult(closing(workspace.beginAngularDimension)),
    finishSketch: closing(workspace.finishSketch),
    extrude: closing(workspace.extrude.begin),
    cutExtrude: closing(workspace.beginCut),
    fillet: closing(workspace.beginFillet),
    measure: () => { dismissParameters(); dismissOffset(); dismissTrimExtend(); fusionMeasurePanel.toggle(); },
    parameters: () => {
      dismissBox();
      dismissOffset();
      dismissTrimExtend();
      if (holeWizard.snapshot().stage !== 'idle' && !workspace.activeCommand) holeWizard.dismiss();
      if (fusionMeasurePanel.isOpen()) fusionMeasurePanel.close();
      openFusionParameters(workspace.part ?? undefined);
    },
    box: () => { dismissParameters(); dismissTrimExtend(); openFusionBox(workspace.part ?? undefined); },
    holeSimple: () => { dismissParameters(); dismissTrimExtend(); holeWizard.start('simple'); },
    holeCounterbore: () => { dismissParameters(); dismissTrimExtend(); holeWizard.start('counterbore'); },
    holeCountersink: () => { dismissParameters(); dismissTrimExtend(); holeWizard.start('countersink'); },
    fit: () => requestView('Показать всё'),
    front: () => requestView('Спереди'),
    back: () => requestView('Сзади'),
    top: () => requestView('Сверху'),
    bottom: () => requestView('Снизу'),
    left: () => requestView('Слева'),
    right: () => requestView('Справа'),
    isometric: () => requestView('Изометрия'),
  }, {
    canUndo,
    canRedo,
    hasSketch: Boolean(workspace.sketch),
    hasSketchEntitySelection: Boolean(workspace.selectedSketchEntityId),
    canToggleConstruction: Boolean(
      workspace.sketch?.entities.some(
        (entity) => entity.id === workspace.selectedSketchEntityId && entity.type === 'line',
      ),
    ),
    canApplyOrientationConstraint: workspace.canApplyOrientationConstraint,
    canApplyFixedConstraint: workspace.canApplyFixedConstraint,
    canApplyCoincidentConstraint: workspace.canApplyCoincidentConstraint,
    canApplyParallelConstraint: workspace.canApplyParallelConstraint,
    canApplyPerpendicularConstraint: workspace.canApplyPerpendicularConstraint,
    canApplyTangentConstraint: workspace.canApplyTangentConstraint,
    canApplyConcentricConstraint: workspace.canApplyConcentricConstraint,
    canApplyEqualConstraint: workspace.canApplyEqualConstraint,
    canApplySymmetryConstraint: workspace.canApplySymmetryConstraint,
    canApplyPointOnCurveConstraint: workspace.canApplyPointOnCurveConstraint,
    canApplyLineDimension: workspace.canApplyLineDimension,
    canApplyDiameterDimension: workspace.canApplyDiameterDimension,
    canApplyRadiusDimension: workspace.canApplyRadiusDimension,
    canApplyAngularDimension: workspace.canApplyAngularDimension,
    canExtrude: workspace.extrude.canStart,
    extrudeDisabledReason: workspace.extrude.disabledReason,
    canCutExtrude: workspace.canCut,
    cutExtrudeDisabledReason: workspace.cutDisabledReason,
    canFillet: workspace.canFillet,
    canParameters: !parametersDisabledReason,
    parametersDisabledReason,
    canBox: !boxDisabledReason,
    boxDisabledReason,
    canTrimSketch: !trimDisabledReason,
    trimDisabledReason,
    trimActive: trimExtendState.tool === 'trim' && trimExtendState.sketchId === workspace.activeSketchId,
    canExtendSketch: !extendDisabledReason,
    extendDisabledReason,
    extendActive: trimExtendState.tool === 'extend' && trimExtendState.sketchId === workspace.activeSketchId,
    canOffsetSketch: !offsetDisabledReason,
    offsetDisabledReason,
    canHoleWizard,
    holeWizardDisabledReason,
  });
}
