import React from 'react';
import type { CadConstraint, CadDimension, CadSketchEntity } from '../../contracts/document';
import type { SketchDisplayFrame } from '../viewport/SketchViewportGeometry';
import type { LiveLineSnap } from './LiveLineInteraction';
import { SketchDimensionAnnotations } from './SketchDimensionAnnotations';
import { projectSketchPoint } from './SketchScreenGeometry';
import type { SketchPointMark, SketchSnap } from './sketchPresentation';
import {
  sketchConstraintBadges, sketchConstraintLabels, sketchConstraintNames, sketchLocalPerPixel,
} from './sketchVisualGeometry';
import { editSketchDimension, type SketchViewSnapshot } from './sketchView';
import { sketchLayerStyle, sketchSvgBasis, useCameraPresentation } from './sketchLayerPresentation';

import { shapeSteps } from '../../contracts/sketchShapes';
const drawingCommands = new Set(['sketch.line', 'sketch.rectangle', 'sketch.circle', 'sketch.arc', ...Object.keys(shapeSteps)]);

interface AnnotationProps {
  frame: SketchDisplayFrame;
  unitPerPixel: number;
  view: SketchViewSnapshot;
  points: readonly SketchPointMark[];
  dimensions: readonly CadDimension[];
  entities: readonly CadSketchEntity[];
  constraints: readonly CadConstraint[];
  displayedIds: ReadonlySet<string>;
  selectionEnabled: boolean;
  snap: SketchSnap | LiveLineSnap | null;
  activeCommand: string | null;
}
export function SketchAnnotationLayers({ frame, unitPerPixel, view, points, dimensions,
  entities, constraints, displayedIds, selectionEnabled, snap, activeCommand }: AnnotationProps) {
  const camera = useCameraPresentation();
  const px = sketchLocalPerPixel(camera, unitPerPixel);
  const markerRadius = 3.1 * px;
  const badgeSize = 15 * px;
  const badges = sketchConstraintBadges(constraints, entities, displayedIds, px);
  const svgBasis = sketchSvgBasis(frame, camera);
  return <>
      {view.settings.points && <svg data-sketch-layer="points" {...svgBasis} style={{ ...sketchLayerStyle, zIndex: 5 }} aria-hidden="true">
        <g transform={camera?.matrix}>
        {points.map((mark, index) => mark.kind === 'center'
          ? <g key={`${mark.entityId}:${index}`} data-point-kind="center" data-entity-id={mark.entityId}
              className="cad-sketch-point-center">
              <circle cx={mark.point[0]} cy={-mark.point[1]} r={markerRadius} vectorEffect="non-scaling-stroke" />
              <circle cx={mark.point[0]} cy={-mark.point[1]} r={markerRadius * 0.34} className="cad-sketch-point-center-dot" />
            </g>
          : <circle key={`${mark.entityId}:${index}`} data-point-kind={mark.kind} data-entity-id={mark.entityId}
              className="cad-sketch-point-endpoint" cx={mark.point[0]} cy={-mark.point[1]} r={markerRadius}
              vectorEffect="non-scaling-stroke" />)}
        </g>
      </svg>}
      {view.settings.dimensions && <svg data-sketch-layer="dimensions" {...svgBasis} style={{ ...sketchLayerStyle, zIndex: 5 }}>
        <g transform={camera?.matrix}>
        <SketchDimensionAnnotations dimensions={dimensions} entities={entities} displayedIds={displayedIds}
          unitPerPixel={unitPerPixel} editable={selectionEnabled && view.dimensionEditReady} onEdit={editSketchDimension} camera={camera} />
        </g>
      </svg>}
      {view.settings.constraints && <svg data-sketch-layer="constraints" {...svgBasis} style={{ ...sketchLayerStyle, zIndex: 5 }} aria-hidden="true">
        <g transform={camera?.matrix}>
        {badges.map(({ constraint, x, y }) =>
          <g key={constraint.id} className="cad-sketch-constraint-badge" data-sketch-constraint-id={constraint.id}
            data-constraint-type={constraint.type} transform={`translate(${x} ${y})`}>
            <title>{sketchConstraintNames[constraint.type] ?? constraint.type}</title>
            <rect width={badgeSize} height={badgeSize} rx={2.5 * px} vectorEffect="non-scaling-stroke" />
            <text x={badgeSize / 2} y={badgeSize / 2} textAnchor="middle" dominantBaseline="central"
              fontSize={10 * px}>{sketchConstraintLabels[constraint.type] ?? constraint.type}</text>
          </g>)}
        </g>
      </svg>}
      {view.settings.snap && snap && drawingCommands.has(activeCommand ?? '') && (() => {
        const at = camera ? projectSketchPoint(camera, snap.point) : null;
        const s = at ? 1 : px, sx = at ? at.x : snap.point[0], sy = at ? at.y : -snap.point[1];
        return <svg data-sketch-layer="snap" data-snap-kind={snap.kind} data-snap-point={snap.point.join(',')}
          data-snap-entity-id={'entityId' in snap ? snap.entityId ?? '' : 'ref' in snap ? snap.ref?.entityId ?? '' : ''}
          {...svgBasis} style={{ ...sketchLayerStyle, zIndex: 6 }} aria-hidden="true">
          <g className="cad-sketch-snap-marker" data-snap-marker="true" transform={`translate(${sx} ${sy})`}>
            <rect x={-7 * s} y={-7 * s} width={14 * s} height={14 * s} rx={2.5 * s} className="cad-sketch-snap-halo" />
            <rect x={-4.5 * s} y={-4.5 * s} width={9 * s} height={9 * s} rx={1.2 * s} strokeWidth={1.5 * s} className="cad-sketch-snap-square" />
            <circle r={1.3 * s} className="cad-sketch-snap-dot" />
          </g>
        </svg>;
      })()}
  </>;
}
