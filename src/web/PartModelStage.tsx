import React from 'react';
import type { CadPlaneName } from '../contracts/commands';
import type { CadSketch } from '../contracts/document';
import type { CadBodyId } from '../contracts/ids';
import type { CadRenderModel, CadViewportPick } from '../contracts/render';
import { CadViewport, type CadViewportViewCommand } from './CadViewport';
import { PartStageStatus } from './PartStageStatus';
import { ViewportTriad } from './ViewportTriad';
import { SketchEditingStage, type SketchEditingStageProps } from './SketchStage';

export interface PartModelStageProps extends Omit<SketchEditingStageProps, 'activeSketch'> {
  activeSketch: Readonly<CadSketch> | null;
  activeWorkspace: string;
  renderModel: CadRenderModel | null;
  runtimeStatus: string;
  fixtureError?: string;
  selectionMode: 'none' | 'face' | 'edge';
  selectedPick?: CadViewportPick | null;
  pickedFaces?: readonly CadViewportPick[];
  fixedPick?: CadViewportPick | null;
  onPick(pick: CadViewportPick): void;
  viewCommand: CadViewportViewCommand;
  selectedBodyId: CadBodyId | null;
  onBodySelect(bodyId: CadBodyId | null, pick?: CadViewportPick): void;
  selectedPlane: CadPlaneName | null;
  onPlaneSelect(plane: CadPlaneName): void;
}

export function PartModelStage(props: PartModelStageProps) {
  if (props.activeWorkspace === 'sketch' && props.activeSketch) {
    return <SketchEditingStage {...props} activeSketch={props.activeSketch} />;
  }

  const {selectionMode,selectedPick,pickedFaces,fixedPick,onPick,viewCommand,selectedBodyId,onBodySelect,selectedPlane,onPlaneSelect} = props;
  const selection = {selectionMode,selectedPick,pickedFaces,fixedPick,onPick,viewCommand,selectedBodyId,onBodySelect,selectedPlane,onPlaneSelect,referencePlanes:props.document.origin.planes};
  return (
    <div
      className="part-model-stage"
      data-testid="part-model-stage"
      data-workarea-kind={props.renderModel ? 'part-model' : 'part-empty'}
      data-selected-base-plane={props.selectedPlane ?? ''}
      data-sketch-context="model"
      data-sketch-support=""
      data-sketch-projection=""
      data-model-context-ready="false"
      data-sketch-view-span=""
      data-sketch-view-center=""
      data-selected-sketch-entity-id=""
    >
      <CadViewport
        model={props.renderModel}
        {...selection}
      />
      <ViewportTriad />
      <PartStageStatus runtimeStatus={props.runtimeStatus} fixtureError={props.fixtureError} />
    </div>
  );
}
