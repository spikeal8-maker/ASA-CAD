import React, { useRef, useState } from 'react';
import type { CadPartDocument, CadSketch } from '../../contracts/document';
import { CadViewport, type CadViewportViewCommand } from '../CadViewport';
import { dimensionLabel, dimensionUnit } from '../SketchDimensionPresentation';
import { SketchSolveStatus } from '../SketchSolveStatus';
import { useActiveSketchSolveOverlay } from '../useActiveSketchSolveOverlay';
import { resetSketchViewportState, sketchDisplayFrame } from '../viewport/SketchViewportGeometry';
import { resolveSketchWorkplaneProjection } from '../viewport/SketchWorkplaneProjection';
import {
  SketchCameraPresentationProvider,
  cameraPresentationData,
  useSketchCameraStage,
} from './SketchCameraStage';

export interface FusionReadOnlySketchStageProps {
  document: Readonly<CadPartDocument>;
  sketch: Readonly<CadSketch>;
  revisionToken: number;
  viewCommand?: CadViewportViewCommand;
}

/**
 * FUS/SCENE01: Fusion read-only presentation of one persisted Sketch outside
 * an edit session. One real CadViewport scene: document origin planes plus the
 * Fusion reference grid, the existing camera/driver (LiveOrbitControls attach),
 * and the solved overlay projected by the actual camera affine mapping. The
 * canvas is never hidden here (no .live-sketch-field rule); when the camera
 * mapping is unavailable the shared overlay layer keeps its legacy frame.
 * Existing view commands (fit / preset views) are forwarded to the same
 * viewport; no second camera or handler is introduced.
 */
export function FusionReadOnlySketchStage({ document, sketch, revisionToken, viewCommand }: FusionReadOnlySketchStageProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [viewport, setViewport] = useState(() => resetSketchViewportState());
  const frame = sketchDisplayFrame(viewport);
  const projection = resolveSketchWorkplaneProjection(sketch.support);
  const solve = useActiveSketchSolveOverlay({ document, sketch, active: true, revisionToken });
  const camera = useSketchCameraStage({
    support: sketch.support,
    renderModel: null,
    stageRef,
    frame,
    setViewport,
    documentId: document.documentId,
    sketchId: sketch.id,
  });
  const dimensions = document.dimensions.filter((item) => sketch.dimensionIds.includes(item.id));

  return (
    <SketchCameraPresentationProvider value={camera.presentation} frame={frame}>
      <div
        ref={stageRef}
        className="part-model-stage fusion-readonly-sketch"
        data-testid="part-model-stage"
        data-sketch-context="read-only"
        data-sketch-id={sketch.id}
        data-sketch-support={sketch.support}
        data-sketch-projection={projection?.kind ?? ''}
        data-model-context-ready={projection?.modelContextReady ? 'true' : 'false'}
        data-camera={cameraPresentationData(camera.presentation)}
        data-model-empty="true"
        data-sketch-view-span={viewport.span}
        data-sketch-view-center={viewport.center.join(',')}
        data-selected-sketch-entity-id=""
      >
        <CadViewport
          model={null}
          sketchOverlay={solve.overlay}
          referencePlanes={document.origin.planes}
          viewCommand={viewCommand}
        />
        <div className="sketch-solve-hud" data-testid="sketch-readonly-hud">
          <strong>{sketch.name}</strong>
          <span data-testid="sketch-readonly-support">Опора: {sketch.support}</span>
          {dimensions.map((dimension) => (
            <span key={dimension.id} data-dimension-id={dimension.id}>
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
