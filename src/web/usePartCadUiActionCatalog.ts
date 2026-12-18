import type { CadUiActionExecutor } from './CadUiAction';
import { fusionMeasurePanel } from './fusion/FusionMeasureState';
import { closeFusionBox, openFusionBox } from './fusion/FusionBox';
import { closeFusionParameters, openFusionParameters } from './fusion/FusionParametersStore';
import { useFusionBoxHoleCatalog } from './fusion/useFusionBoxHoleCatalog';
import { useFusionOffsetCatalog } from './fusion/useFusionOffsetCatalog';
import { useFusionShellCatalog } from './fusion/useFusionShellCatalog';
import { useFusionTrimExtendCatalog } from './fusion/useFusionTrimExtendCatalog';
import { holeWizard } from './fusion/HoleWizard';
import { useFusionChamferCatalog } from './fusion/useFusionChamferCatalog';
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
  const { holeState, canHoleWizard, holeWizardDisabledReason, boxDisabledReason } =
    useFusionBoxHoleCatalog(workspace, editorMode);
  const offsetCatalog = useFusionOffsetCatalog(workspace, editorMode);
  const trimExtend = useFusionTrimExtendCatalog(workspace, editorMode);
  const shellCatalog = useFusionShellCatalog(workspace, editorMode,
    holeState.stage !== 'idle' ? 'Завершите мастер отверстий' : undefined);
  const closeBox = () => closeFusionBox(workspace.part ?? undefined);
  const closeOffset = offsetCatalog.dismiss;
  const closeParams = () => closeFusionParameters(workspace.part ?? undefined);
  const closeShell = shellCatalog.dismiss;
  const chamfer = useFusionChamferCatalog(workspace, editorMode);
  const closeTrim = trimExtend.dismiss;
  const resetUi = () => {
    closeBox(); closeOffset(); closeTrim();
    if (holeWizard.snapshot().stage !== 'idle' && !workspace.activeCommand) holeWizard.dismiss();
    if (fusionMeasurePanel.isOpen()) fusionMeasurePanel.close();
  };
  const hole = (kind: 'simple' | 'counterbore' | 'countersink') => {
    closeParams(); closeShell(); closeTrim(); holeWizard.start(kind);
  };
  const parametersDisabledReason = editorMode !== 'fusion' ? 'Параметры доступны в оболочке Fusion'
    : !workspace.part ? 'Параметры доступны только для детали'
    : holeState.stage !== 'idle' ? 'Завершите мастер отверстий'
    : workspace.activeCommand ? 'Завершите текущую операцию' : undefined;
  const closing = <A extends unknown[], R>(fn: (...args: A) => R) => (...args: A): R => {
    closeTrim();
    closeShell();
    return fn(...args);
  };
  const toggleTrimExtend = (tool: 'trim' | 'extend') => {
    if (!workspace.activeSketchId || workspace.activeCommand) return;
    closeParams();
    closeOffset();
    closeShell();
    if (fusionMeasurePanel.isOpen()) fusionMeasurePanel.close();
    trimExtend.toggle(tool);
  };
  return useM2CadUiActions({
    newDocument: async () => { closeBox(); closeParams(); closeShell(); closeTrim(); await newDocument(); },
    open: async () => { closeBox(); closeParams(); closeShell(); closeTrim(); await open(); },
    save: ignoreResult(save), undo, redo, rebuild,
    createSketch: closing(workspace.beginCreateSketch),
    line: closing(workspace.beginLine),
    rectangle: closing(workspace.beginRectangle),
    circle: closing(workspace.beginCircle),
    arc: closing(workspace.beginArc),
    trimSketch: () => toggleTrimExtend('trim'),
    extendSketch: () => toggleTrimExtend('extend'),
    offset: () => {
      closeTrim();
      closeShell();
      if (!workspace.activeSketchId || !workspace.selectedSketchEntityId) return;
      closeParams();
      if (fusionMeasurePanel.isOpen()) fusionMeasurePanel.close();
      offsetCatalog.open();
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
    chamfer: chamfer.begin,
    measure: () => { closeParams(); closeOffset(); closeShell(); closeTrim(); fusionMeasurePanel.toggle(); },
    parameters: () => { closeShell(); resetUi(); openFusionParameters(workspace.part ?? undefined); },
    box: () => { closeShell(); closeParams(); closeTrim(); openFusionBox(workspace.part ?? undefined); },
    shell: () => { closeParams(); resetUi(); shellCatalog.open(); },
    holeSimple: () => hole('simple'),
    holeCounterbore: () => hole('counterbore'),
    holeCountersink: () => hole('countersink'),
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
    canChamfer: chamfer.canChamfer,
    chamferDisabledReason: chamfer.chamferDisabledReason,
    canParameters: !parametersDisabledReason,
    parametersDisabledReason,
    canBox: !boxDisabledReason,
    boxDisabledReason,
    canShell: !shellCatalog.shellDisabledReason,
    shellDisabledReason: shellCatalog.shellDisabledReason,
    canTrimSketch: !trimExtend.trimDisabledReason,
    trimDisabledReason: trimExtend.trimDisabledReason,
    trimActive: trimExtend.state.tool === 'trim' && trimExtend.state.sketchId === workspace.activeSketchId,
    canExtendSketch: !trimExtend.extendDisabledReason,
    extendDisabledReason: trimExtend.extendDisabledReason,
    extendActive: trimExtend.state.tool === 'extend' && trimExtend.state.sketchId === workspace.activeSketchId,
    canOffsetSketch: !offsetCatalog.offsetDisabledReason,
    offsetDisabledReason: offsetCatalog.offsetDisabledReason,
    canHoleWizard,
    holeWizardDisabledReason,
  });
}
