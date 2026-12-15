import React from 'react';
import type { CadPartDocument, CadSketch } from '../contracts/document';
import { CadViewport, type CadViewportProps } from './CadViewport';
import { ViewportTriad } from './ViewportTriad';
import { dimensionLabel, dimensionUnit } from './SketchDimensionPresentation';
import { SketchSolveStatus } from './SketchSolveStatus';
import { useActiveSketchSolveOverlay } from './useActiveSketchSolveOverlay';
import { SketchViewportFrameProvider } from './viewport/SketchViewportFrameContext';
import { resetSketchViewportState, sketchDisplayFrame } from './viewport/SketchViewportGeometry';
import { resolveSketchWorkplaneProjection } from './viewport/SketchWorkplaneProjection';

export interface SketchReadOnlyStageProps extends Pick<CadViewportProps,
  'viewCommand' | 'selectionMode' | 'onPick' | 'selectedPlane' | 'onPlaneSelect' | 'selectedBodyId' | 'onBodySelect'> {
  document: Readonly<CadPartDocument>;
  sketch: Readonly<CadSketch>;
  revisionToken: number;
}

/** Read-only presentation of one persisted Sketch outside an edit-session. */
export function SketchReadOnlyStage({ document, sketch, revisionToken, ...bindings }: SketchReadOnlyStageProps) {
  const projection = resolveSketchWorkplaneProjection(sketch.support);
  const plane = projection.kind === 'origin-plane' ? projection.support : undefined;
  const viewport = resetSketchViewportState();
  const frame = sketchDisplayFrame(viewport);
  const solve = useActiveSketchSolveOverlay({
    document,
    sketch,
    active: true,
    revisionToken,
  });
  const dimensions = document.dimensions.filter((item) => sketch.dimensionIds.includes(item.id));

  return (
    <SketchViewportFrameProvider frame={frame}>
      <div
        className="part-model-stage kompas-finished-sketch"
        data-selected-base-plane={bindings.selectedPlane ?? ''}
        data-testid="part-model-stage"
        data-sketch-context="read-only"
        data-sketch-id={sketch.id}
        data-sketch-support={sketch.support}
        data-sketch-projection={projection?.kind ?? ''}
        data-model-context-ready={projection?.modelContextReady ? 'true' : 'false'}
        data-sketch-view-span={viewport.span}
        data-sketch-view-center={viewport.center.join(',')}
        data-selected-sketch-entity-id=""
      >
        <CadViewport {...bindings} model={null} referencePlanes={document.origin.planes}
          sketchPlane={plane} sketchOverlay={plane ? solve.overlay : null} />
        <ViewportTriad />
        <div className="sketch-solve-hud" data-testid="sketch-readonly-hud">
          <strong>{sketch.name}</strong>
          <span data-testid="sketch-readonly-support">Опора: {sketch.support}</span>
          {!plane && <span>Плоскость опоры недоступна для показа контура</span>}
          {dimensions.map((dimension) => (
            <span key={dimension.id} data-dimension-id={dimension.id}>
              {dimensionLabel(dimension.name, dimension.type)}: {dimension.value} {dimensionUnit(dimension.type)}
            </span>
          ))}
          <SketchSolveStatus snapshot={solve.snapshot} />
          <span>Только просмотр</span>
        </div>
      </div>
    </SketchViewportFrameProvider>
  );
}
