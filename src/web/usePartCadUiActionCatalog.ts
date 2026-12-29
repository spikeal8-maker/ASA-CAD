import {kompasInspectionBindings} from './kompas/kompasInspectionBindings';
import { useDraftAngle } from './solidDraft/useDraftAngle';
import type { CadUiActionBindings, CadUiActionExecutor } from './CadUiAction';
import { closeFusionMeasurePanel, toggleFusionMeasurePanel } from './fusion/FusionMeasurePanelActions';
import { closeFusionBox, openFusionBox } from './fusion/FusionBox';
import { closeFusionParameters, openFusionParameters } from './fusion/FusionParametersStore';
import { useFusionBoxHoleCatalog } from './fusion/useFusionBoxHoleCatalog';
import { useFusionOffsetCatalog } from './fusion/useFusionOffsetCatalog';
import { useFusionShellCatalog } from './fusion/useFusionShellCatalog';
import { useFusionTrimExtendCatalog } from './fusion/useFusionTrimExtendCatalog';
import { useFusionSketchFilletCatalog } from './fusion/useFusionSketchFilletCatalog';
import { temporaryHole, holeWizard } from './fusion/HoleWizard';
import { useFusionChamferCatalog } from './fusion/useFusionChamferCatalog';
import { useFusionMeasureEdgeAreaCatalog } from './fusion/useFusionMeasureEdgeAreaCatalog';
import { useEditorMode } from './EditorMode';
import { useM2CadUiActions } from './useM2CadUiActions';
import { shapeBindings } from './sketchShapes/ShapeTool';
import { useRevolveUiCatalog } from './RevolveUiActions';
import { clearPartSketchSelection } from './PartSketchSelection';
import type { PartCadUiActionCatalogOptions, PartSketchWorkspace, ResultExecutor } from './PartCadUiActionCatalogTypes';
export type { PartCadUiActionCatalogOptions } from './PartCadUiActionCatalogTypes';


const ignoreResult = (executor: ResultExecutor): CadUiActionExecutor => async () => {
  await executor();
};

/** App-level wiring for the one shared desktop/mobile/search CadUiAction catalog. */
export function usePartCadUiActionCatalog(options: PartCadUiActionCatalogOptions, files?:CadUiActionBindings) {
  const {
    workspace, canUndo, canRedo, newDocument, open, save, undo, redo, rebuild,
    horizontalConstraint, verticalConstraint, fixedConstraint,
    concentricConstraint, equalConstraint, symmetricConstraint, pointOnCurveConstraint,
    requestView,
  } = options;
  const editorMode = useEditorMode();
  const { holeState, canHoleWizard, holeWizardDisabledReason, boxDisabledReason } =
    useFusionBoxHoleCatalog(workspace, editorMode);
  const oc = useFusionOffsetCatalog(workspace, editorMode);
  const te = useFusionTrimExtendCatalog(workspace, editorMode);
  const wizardBusy = holeState.stage !== 'idle' ? 'Завершите мастер отверстий' : undefined;
  const occupied = wizardBusy ?? (workspace.activeCommand ? 'Завершите текущую операцию' : undefined);
  const shl = useFusionShellCatalog(workspace, editorMode, wizardBusy);
  const sf = useFusionSketchFilletCatalog(workspace, editorMode);
  const closeBox = () => closeFusionBox(workspace.part ?? undefined);
  const of = oc.dismiss;
  const pr = () => closeFusionParameters(workspace.part ?? undefined);
  const shut = shl.dismiss;
  const draftAngle = useDraftAngle(workspace, editorMode, wizardBusy);
  const chamfer = useFusionChamferCatalog(workspace, editorMode);
  const dt = sf.dismissTools;
  const ms = useFusionMeasureEdgeAreaCatalog(workspace, editorMode);
  const resetUi = () => {
    closeBox(); of(); dt();
    if (holeWizard.snapshot().stage !== 'idle' && !workspace.activeCommand) holeWizard.dismiss();
    closeFusionMeasurePanel();
  };
  const hole = (kind: 'simple' | 'counterbore' | 'countersink') => {
    pr(); shut(); dt(); holeWizard.start(kind);
  };
  const parametersDisabledReason = editorMode !== 'fusion' ? 'Параметры доступны в оболочке Fusion'
    : !workspace.part ? 'Параметры доступны только для детали'
    : holeState.stage !== 'idle' ? 'Завершите мастер отверстий'
    : workspace.activeCommand ? 'Завершите текущую операцию' : undefined;
  const rv = useRevolveUiCatalog(workspace, editorMode);
  const closing = <A extends unknown[], R>(fn: (...args: A) => R) => (...args: A): R => {
    dt();
    shut();
    return fn(...args);
  };
  const toggleTrimExtend = (tool: 'trim' | 'extend') => {
    if (!workspace.activeSketchId || workspace.activeCommand) return;
    sf.closeForTrimExtend();
    shut();
    te.toggle(tool);
  };
  return useM2CadUiActions({
    newDocument: async () => { closeBox(); pr(); shut(); dt(); await newDocument(); },
    open: async () => { closeBox(); pr(); shut(); dt(); await open(); },
    save: ignoreResult(save), undo, redo, rebuild,
    createSketch: () => {
      clearPartSketchSelection(workspace.part);
      // The KOMPAS hole wizard owns its separate "Подтвердить грань" step.
      return closing(workspace.beginCreateSketch)(editorMode==='kompas' && holeWizard.snapshot().stage==='support');
    },
    line: closing(workspace.beginLine),
    rectangle: closing(workspace.beginRectangle),
    circle: closing(workspace.beginCircle),
    arc: closing(workspace.beginArc),
    trimSketch: () => toggleTrimExtend('trim'),
    extendSketch: () => toggleTrimExtend('extend'),
    offset: () => {
      dt();
      shut();
      if (!workspace.activeSketchId || !workspace.selectedSketchEntityId) return;
      pr();
      closeFusionMeasurePanel();
      oc.open();
    },
    filletSketch: closing(sf.activate),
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
    revolve: closing(rv.revolve),
    cutRevolve: closing(rv.cutRevolve),
    fillet: closing(workspace.beginFillet),
    chamfer: chamfer.begin,
    measureEdge: ms.beginEdge,
    measureArea: ms.beginArea,
    measure: () => { pr(); of(); shut(); dt(); toggleFusionMeasurePanel(); },
    parameters: () => { shut(); resetUi(); openFusionParameters(workspace.part ?? undefined); },
    box: () => { shut(); pr(); dt(); openFusionBox(workspace.part ?? undefined); },
    shell: () => { pr(); resetUi(); shl.open(); },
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
    ...rv.state,
    canFillet: workspace.canFillet && !occupied,
    solidFilletDisabledReason: occupied,
    canChamfer: chamfer.canChamfer && !occupied,
    chamferDisabledReason: occupied ?? chamfer.chamferDisabledReason,
    canMeasureEdge: ms.canMeasureEdge,
    measureEdgeDisabledReason: ms.measureEdgeDisabledReason,
    canMeasureArea: ms.canMeasureArea,
    measureAreaDisabledReason: ms.measureAreaDisabledReason,
    canParameters: !parametersDisabledReason,
    parametersDisabledReason,
    canBox: !boxDisabledReason,
    boxDisabledReason,
    canShell: !shl.shellDisabledReason,
    shellDisabledReason: shl.shellDisabledReason,
    canTrimSketch: !te.trimDisabledReason,
    trimDisabledReason: te.trimDisabledReason,
    trimActive: te.state.tool === 'trim' && te.state.sketchId === workspace.activeSketchId,
    canExtendSketch: !te.extendDisabledReason,
    extendDisabledReason: te.extendDisabledReason,
    extendActive: te.state.tool === 'extend' && te.state.sketchId === workspace.activeSketchId,
    canOffsetSketch: !oc.offsetDisabledReason,
    offsetDisabledReason: oc.offsetDisabledReason,
    ...sf.props,
    canHoleWizard,
    holeWizardDisabledReason,
  }, {
    ...files,
    ...kompasInspectionBindings(workspace,editorMode),
    ...shapeBindings(workspace,editorMode,()=>{pr();resetUi();shut();}),
    'part.draft': draftAngle,
    'part.draftEdge': draftAngle.edge,
    'part.fullFillet': {
      enabled: workspace.canFillet && !occupied,
      disabledReason: occupied ?? 'Сначала постройте тело',
      execute: closing(workspace.fullFillet.begin),
    },
    'part.offsetFace': occupied ? {enabled:false,disabledReason:occupied} : workspace.pressPull.binding,
    'view.dim':{execute:()=>requestView('Диметрия')},
    ...(temporaryHole(editorMode,workspace.part?.documentId) && {
      'system.save':{enabled:false,disabledReason:'Завершите или отмените создание отверстия'},
      'system.saveAs':{enabled:false,disabledReason:'Завершите или отмените создание отверстия'},
    }),
  });
}
