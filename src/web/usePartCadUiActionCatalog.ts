import { useSyncExternalStore } from 'react';
import type { CadUiActionExecutor } from './CadUiAction';
import { fusionMeasurePanel } from './fusion/FusionMeasureState';
import { boxAdditiveAvailability } from '../application/commands/BoxFeature';
import { closeFusionBox, openFusionBox } from './fusion/FusionBox';
import { closeFusionOffset, getFusionOffsetStateFor, openFusionOffset, subscribeFusionOffset } from './fusion/FusionOffset';
import { closeFusionParameters, openFusionParameters } from './fusion/FusionParametersStore';
import { holeWizard } from './fusion/HoleWizard';
import { beginFusionChamfer } from './fusion/FusionChamferState';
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
  const chamferDisabledReason = editorMode !== 'fusion' ? 'Фаска доступна в оболочке Fusion'
    : !workspace.part ? 'Фаска доступна только для детали'
    : workspace.activeWorkspace === 'sketch' || workspace.sketch ? 'Завершите редактирование эскиза'
    : !workspace.part.bodies.length ? 'Сначала постройте тело'
    : workspace.activeCommand ? 'Завершите текущую операцию' : undefined;
  const canChamfer = !chamferDisabledReason;
  const parametersDisabledReason = editorMode !== 'fusion' ? 'Параметры доступны в оболочке Fusion'
    : !workspace.part ? 'Параметры доступны только для детали'
    : holeState.stage !== 'idle' ? 'Завершите мастер отверстий'
    : workspace.activeCommand ? 'Завершите текущую операцию' : undefined;
  return useM2CadUiActions({
    newDocument: async () => { dismissBox(); dismissParameters(); await newDocument(); },
    open: async () => { dismissBox(); dismissParameters(); await open(); },
    save: ignoreResult(save), undo, redo, rebuild,
    createSketch: workspace.beginCreateSketch,
    line: workspace.beginLine,
    rectangle: workspace.beginRectangle,
    circle: workspace.beginCircle,
    arc: workspace.beginArc,
    offset: () => {
      if (workspace.activeSketchId && workspace.selectedSketchEntityId) {
        dismissParameters();
        if (fusionMeasurePanel.isOpen()) fusionMeasurePanel.close();
        openFusionOffset(workspace.activeSketchId, workspace.selectedSketchEntityId);
      }
    },
    deleteSketchEntity: ignoreResult(workspace.deleteSelectedSketchEntity),
    constructionToggle: ignoreResult(workspace.toggleSelectedConstruction),
    horizontalConstraint: ignoreResult(horizontalConstraint),
    verticalConstraint: ignoreResult(verticalConstraint),
    fixedConstraint: ignoreResult(fixedConstraint),
    coincidentConstraint: ignoreResult(workspace.beginCoincidentConstraint),
    parallelConstraint: ignoreResult(workspace.beginParallelConstraint),
    perpendicularConstraint: ignoreResult(workspace.beginPerpendicularConstraint),
    tangentConstraint: ignoreResult(workspace.beginTangentConstraint),
    concentricConstraint: ignoreResult(concentricConstraint),
    equalConstraint: ignoreResult(equalConstraint),
    symmetricConstraint: ignoreResult(symmetricConstraint),
    pointOnCurveConstraint: ignoreResult(pointOnCurveConstraint),
    linearDimension: ignoreResult(workspace.beginLinearDimension),
    horizontalDimension: ignoreResult(workspace.beginHorizontalDimension),
    verticalDimension: ignoreResult(workspace.beginVerticalDimension),
    diameterDimension: ignoreResult(workspace.beginDiameterDimension),
    radiusDimension: ignoreResult(workspace.beginRadiusDimension),
    angularDimension: ignoreResult(workspace.beginAngularDimension),
    finishSketch: workspace.finishSketch,
    extrude: workspace.extrude.begin,
    cutExtrude: workspace.beginCut,
    fillet: workspace.beginFillet,
    chamfer: beginFusionChamfer,
    measure: () => { dismissParameters(); dismissOffset(); fusionMeasurePanel.toggle(); },
    parameters: () => {
      dismissBox();
      dismissOffset();
      if (holeWizard.snapshot().stage !== 'idle' && !workspace.activeCommand) holeWizard.dismiss();
      if (fusionMeasurePanel.isOpen()) fusionMeasurePanel.close();
      openFusionParameters(workspace.part ?? undefined);
    },
    box: () => { dismissParameters(); openFusionBox(workspace.part ?? undefined); },
    holeSimple: () => { dismissParameters(); holeWizard.start('simple'); },
    holeCounterbore: () => { dismissParameters(); holeWizard.start('counterbore'); },
    holeCountersink: () => { dismissParameters(); holeWizard.start('countersink'); },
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
    canChamfer,
    chamferDisabledReason,
    canParameters: !parametersDisabledReason,
    parametersDisabledReason,
    canBox: !boxDisabledReason,
    boxDisabledReason,
    canOffsetSketch: !offsetDisabledReason,
    offsetDisabledReason,
    canHoleWizard,
    holeWizardDisabledReason,
  });
}
