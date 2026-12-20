import type { CadPoint2 } from '../contracts/document';
import type { CadViewportPick } from '../contracts/render';
import type { ExtrudeOperationController } from './useExtrudeOperationController';
import type { SketchDimensionCreationState } from './useSketchDimensionCreationControllers';
import type { SketchLineNumericInput } from './SketchLineNumericInput';
import type { SketchArcNumericInput } from './SketchArcNumericInput';
import type { SketchCircleNumericInput } from './SketchCircleNumericInput';
import type { SketchRectangleDraft } from './useSketchRectangleTool';

export interface ParameterPanelProps {
  activeCommand: string | null;
  lineInput: SketchLineNumericInput;
  arcInput: SketchArcNumericInput;
  circleInput: SketchCircleNumericInput;
  requiresFaceSelection: boolean;
  fullFillet: ReturnType<typeof import('./useFullFillet').useFullFillet>;
  pressPull: ReturnType<typeof import('./fusion/PressPullController').usePressPullController>;
  selectedPick: CadViewportPick | null;
  sketchPlane: 'XY' | 'XZ' | 'YZ';
  setSketchPlane: (plane: 'XY' | 'XZ' | 'YZ') => void;
  rectangleWidth: number;
  rectangleHeight: number;
  setRectangleWidth: (value: number) => void;
  setRectangleHeight: (value: number) => void;
  rectangleDraft: SketchRectangleDraft;
  onRectanglePoint: (point: CadPoint2) => void | Promise<void>;
  commitRectanglePreview: () => void | Promise<boolean>;
  circleDiameter: number;
  setCircleDiameter: (value: number) => void;
  solvedProfile?: Readonly<import('../contracts/document').CadSketch> | null;
  extrude: ExtrudeOperationController;
  filletRadius: number;
  setFilletRadius: (value: number) => void;
  dimensionEditValue: number;
  setDimensionEditValue: (value: number) => void;
  dimensionCreation: SketchDimensionCreationState;
  onCreateSketch: () => void;
  onCreateRectangle: () => void;
  onCreateCircle: () => void;
  onCut: () => void;
  onFillet: () => void;
  onDimensionEdit: () => void;

  onCancel: () => void;
}
