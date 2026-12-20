import React, { useRef, useState } from 'react';
import type { CadPartDocument, CadSketch } from '../../contracts/document';
import type { CadBodyId } from '../../contracts/ids';
import type { CadPlaneName } from '../../contracts/commands';
import type { CadRenderModel, CadViewportPick } from '../../contracts/render';
import { CadViewport, type CadViewportViewCommand } from '../CadViewport';
import { dimensionLabel, dimensionUnit } from '../SketchDimensionPresentation';
import { SketchSolveStatus } from '../SketchSolveStatus';
import { useActiveSketchSolveOverlay } from '../useActiveSketchSolveOverlay';
import { resetSketchViewportState, sketchDisplayFrame } from '../viewport/SketchViewportGeometry';
import { resolveSketchWorkplaneProjection } from '../viewport/SketchWorkplaneProjection';
import { SketchCameraPresentationProvider, cameraPresentationData } from './SketchCameraStage';
import { useSketchCameraPresentation } from './useSketchCameraPresentation';

export interface FusionReadOnlySketchStageProps {
  document: Readonly<CadPartDocument>;
  sketch: Readonly<CadSketch>;
  revisionToken: number;
  renderModel?: CadRenderModel | null;
  viewCommand?: CadViewportViewCommand;
  selectionMode?: 'none' | 'face' | 'edge';
  onPick?: (pick: CadViewportPick) => void;
  selectedBodyId?: CadBodyId | null;
  onBodySelect?: (bodyId: CadBodyId | null) => void;
  selectedPlane?: CadPlaneName | null;
  onPlaneSelect?: (plane: CadPlaneName) => void;
}

/**
 * FUS/SCENE01: Fusion read-only presentation of one persisted Sketch outside
 * an edit session. One real CadViewport scene: document origin planes plus the
 * solved overlay projected by the actual camera affine mapping, the existing
 * camera/driver (LiveOrbitControls attach), and the shared view commands.
 * Read-only presentation mode (v2): the shared camera is never re-oriented and
 * the edit 2D frame is never adopted on attach, and no edit mutation readiness
 * is registered. The existing typed selection/body/plane bindings of the
 * PartModelStage contract are forwarded to the same viewport unchanged. The
 * overlay renders only for a ready actual-camera mapping: an invalid or
 * unsupported projection is suppressed, never replaced by a screen-fixed
 * legacy frame. The canvas is never hidden here (no .live-sketch-field rule).
 */
export function FusionReadOnlySketchStage({
  document, sketch, revisionToken, renderModel = null, viewCommand,
  selectionMode, onPick, selectedBodyId, onBodySelect, selectedPlane, onPlaneSelect,
}: FusionReadOnlySketchStageProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [viewport] = useState(() => resetSketchViewportState());
  const frame = sketchDisplayFrame(viewport);
  const projection = React.useMemo(() => resolveSketchWorkplaneProjection(sketch.support, document, renderModel),
    [sketch.support, document.stableReferences, renderModel]);
  const solve = useActiveSketchSolveOverlay({ document, sketch, active: true, revisionToken });
  const presentation = useSketchCameraPresentation({ projection, stageRef, frame, readOnly: true });
  const cameraReady = presentation.mode === 'camera' && presentation.ready;
  const dimensions = document.dimensions.filter((item) => sketch.dimensionIds.includes(item.id));

  return (
    <SketchCameraPresentationProvider value={presentation} frame={frame}>
      <div
        ref={stageRef}
        className="part-model-stage fusion-readonly-sketch"
        data-testid="part-model-stage"
        data-sketch-context="read-only"
        data-sketch-id={sketch.id}
        data-sketch-support={sketch.support}
        data-sketch-projection={projection?.kind ?? ''}
        data-model-context-ready={projection?.modelContextReady ? 'true' : 'false'}
        data-camera={cameraPresentationData(presentation)}
        data-model-empty={renderModel ? 'false' : 'true'}
        data-sketch-view-span={viewport.span}
        data-sketch-view-center={viewport.center.join(',')}
        data-selected-sketch-entity-id=""
        data-selected-base-plane={selectedPlane ?? ''}
      >
        <CadViewport
          model={renderModel}
          sketchOverlay={cameraReady ? solve.overlay : null}
          referencePlanes={document.origin.planes}
          viewCommand={viewCommand}
          selectionMode={selectionMode}
          onPick={onPick}
          selectedBodyId={selectedBodyId}
          onBodySelect={onBodySelect}
          selectedPlane={selectedPlane}
          onPlaneSelect={onPlaneSelect}
        />
        <div className="sketch-solve-hud" data-testid="sketch-readonly-hud">
          <strong>{sketch.name}</strong>
          <span data-testid="sketch-readonly-support">Опора: {projection.kind === 'stable-reference' ? 'Грань' : sketch.support}</span>
          {dimensions.map((dimension) => (
            <span key={dimension.id} data-readonly-dimension-id={dimension.id}>
              {dimensionLabel(dimension.name, dimension.type)}: {dimension.value} {dimensionUnit(dimension.type)}
            </span>
          ))}
          <SketchSolveStatus snapshot={solve.snapshot} />
          <span>Только просмотр</span>
        </div>
      </div>
    </SketchCameraPresentationProvider>
  );
}
