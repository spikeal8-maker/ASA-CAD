import type { ParameterPanelProps } from './ParameterPanelTypes';
import type { usePartSketchWorkspace } from './usePartSketchWorkspace';

/** Both engineering presentations bind to the same sketch and feature controls. */
export function partPanelProps(workspace: ReturnType<typeof usePartSketchWorkspace>): ParameterPanelProps {
  return {
    activeCommand: workspace.activeCommand,
    lineInput: workspace.lineInput,
    arcInput: workspace.arcInput,
    circleInput: workspace.circleInput,
    requiresFaceSelection: workspace.hasSolid && !workspace.selectedPlane && workspace.activeCommand === 'part.sketch.create',
    fullFillet: workspace.fullFillet,
    pressPull: workspace.pressPull,
    selectedPick: workspace.selectedPick,
    sketchPlane: workspace.sketchPlane,
    setSketchPlane: workspace.setSketchPlane,
    rectangleWidth: workspace.rectangleWidth,
    rectangleHeight: workspace.rectangleHeight,
    setRectangleWidth: workspace.setRectangleWidth,
    setRectangleHeight: workspace.setRectangleHeight,
    rectangleDraft: workspace.rectangleDraft,
    onRectanglePoint: workspace.handleSketchRectanglePoint,
    commitRectanglePreview: workspace.commitRectanglePreview,
    circleDiameter: workspace.circleDiameter,
    setCircleDiameter: workspace.setCircleDiameter,
    solvedProfile: workspace.solvedProfile,
    extrude: workspace.extrude,
    filletRadius: workspace.filletRadius,
    setFilletRadius: workspace.setFilletRadius,
    dimensionEditValue: workspace.dimensionEditValue,
    setDimensionEditValue: workspace.setDimensionEditValue,
    dimensionCreation: workspace.dimensionCreation,
    onCreateSketch: workspace.commitCreateSketch,
    onCreateRectangle: workspace.commitRectangle,
    onCreateCircle: workspace.commitCircle,
    onCut: workspace.commitCut,
    onFillet: workspace.commitFillet,
    onDimensionEdit: workspace.commitDimensionEdit,
    onCancel: workspace.cancelCommand,
  };
}
