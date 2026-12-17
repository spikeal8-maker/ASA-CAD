import React, { useEffect } from 'react';
import type { CadConstraint, CadDimension, CadSketch, CadSketchEntity } from '../../contracts/document';
import type { CadRenderModel } from '../../contracts/render';
import type { SketchEditingStageProps } from '../SketchEditingStage';
import type { SketchDisplayFrame, SketchViewportState } from '../viewport/SketchViewportGeometry';
import type { SketchWorkplaneProjection } from '../viewport/SketchWorkplaneProjection';
import { useSketchCameraPresentationValue } from './useSketchCameraPresentation';
import { visibleLocalBounds } from './SketchCameraStage';
export {
  cameraPresentationData, SketchCameraPresentationProvider, useSketchCameraStage,
} from './SketchCameraStage';
import type { LiveLineSnap } from './LiveLineInteraction';
import { liveLineInteraction } from './LiveLineInteraction';
import { SketchDimensionAnnotations } from './SketchDimensionAnnotations';
import { projectSketchPoint } from './SketchScreenGeometry';
import {
  sketchGridTicks, sketchLocalPerPixel, sketchConstraintBadges, sketchConstraintLabels, sketchConstraintNames,
  type SketchPointMark, type SketchSnap,
} from './sketchPresentation';
import { editSketchDimension, publishSketchView, type SketchViewSnapshot } from './sketchView';
import type { CadSketchSolveSnapshot } from '../../application/SketchSolveSession';

/** A05: ready actual-camera presentation, or null to keep the legacy frame basis. */
function useCameraPresentation() {
  const presentation = useSketchCameraPresentationValue();
  return presentation.mode === 'camera' && presentation.ready ? presentation : null;
}

const layerStyle: React.CSSProperties = {
  position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none',
};
const drawingCommands = new Set(['sketch.line', 'sketch.rectangle', 'sketch.circle', 'sketch.arc']);
const PROFILE_HATCH_ID = 'asa-sketch-profile-hatch';

interface GridProps {
  frame: SketchDisplayFrame;
  step: number;
  unitPerPixel: number;
  grid: boolean;
  profiles: boolean;
  profile: string | null;
}
/** Grid and profile decoration share the active stage's exact display frame. */
export function SketchGridLayers({ frame, step, unitPerPixel, grid, profiles, profile }: GridProps) {
  const camera = useCameraPresentation();
  const bounds = camera ? visibleLocalBounds(camera) ?? frame : frame;
  const px = sketchLocalPerPixel(camera, unitPerPixel);
  const gridXs = sketchGridTicks(bounds.minX, bounds.maxX, step);
  const gridYs = sketchGridTicks(bounds.minY, bounds.maxY, step);
  const svgBasis = {
    viewBox: camera ? `0 0 ${camera.width} ${camera.height}` : frame.viewBox,
    preserveAspectRatio: (camera ? 'none' : 'xMidYMid meet') as 'none' | 'xMidYMid meet',
  };
  const hatchPitch = 13 * px;
  return <>
      {grid && <svg data-sketch-layer="grid" data-grid-minor-step={step} data-grid-major-step={step * 5}
        {...svgBasis} style={{ ...layerStyle, zIndex: 0 }} aria-hidden="true">
        <g transform={camera?.matrix}>
        <g className="live-sketch-grid-lines" strokeWidth="1">
          {gridXs.map(({ value: x, major }) => <line key={`x${x}`} data-grid-axis="x" data-grid-kind={major ? 'major' : 'minor'}
            x1={x} y1={bounds.minY} x2={x} y2={bounds.maxY} vectorEffect="non-scaling-stroke" />)}
          {gridYs.map(({ value: y, major }) => <line key={`y${y}`} data-grid-axis="y" data-grid-kind={major ? 'major' : 'minor'}
            x1={bounds.minX} y1={y} x2={bounds.maxX} y2={y} vectorEffect="non-scaling-stroke" />)}
        </g>
        <circle data-sketch-origin-ring="true" data-outer-radius-px="10" className="cad-sketch-origin-ring"
          cx={0} cy={0} r={9.5 * px} vectorEffect="non-scaling-stroke" />
        <line data-sketch-axis="x" className="cad-sketch-axis-x" x1={bounds.minX} y1={0} x2={bounds.maxX} y2={0}
          stroke="#e89797" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        <line data-sketch-axis="y" className="cad-sketch-axis-y" x1={0} y1={bounds.minY} x2={0} y2={bounds.maxY}
          stroke="#97e897" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        <g className="live-sketch-grid-labels" fontSize={13.5 * px} strokeWidth={2.6 * px}>
          {gridXs.filter(tick => tick.major && tick.value < 0).map(({ value }) =>
            <text key={`label-x${value}`} data-grid-label-axis="x" data-grid-label-value={value}
              transform={`translate(${value} ${8 * px}) rotate(90)`} dominantBaseline="middle">{value}</text>)}
          {gridYs.filter(tick => tick.major && tick.value < 0).map(({ value }) =>
            <text key={`label-y${value}`} data-grid-label-axis="y" data-grid-label-value={-value}
              transform={`translate(${10 * px} ${value - 3 * px}) rotate(90)`}
              dominantBaseline="middle" textAnchor="end">{-value}</text>)}
        </g>
        </g>
      </svg>}
      {profiles && <svg data-sketch-layer="profiles" data-closed-profile={profile ? 'true' : 'false'} {...svgBasis}
        style={{ ...layerStyle, zIndex: 1 }} aria-hidden="true">
        <defs>
          <pattern id={PROFILE_HATCH_ID} patternUnits="userSpaceOnUse" width={hatchPitch} height={hatchPitch}
            patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2={hatchPitch} stroke="#2f95c4" strokeOpacity="0.2" strokeWidth={px} />
          </pattern>
        </defs>
        <g transform={camera?.matrix}>
        {profile && <path data-sketch-profile-fill="true" d={profile} fill="#5eb4da" fillOpacity="0.15" fillRule="evenodd" />}
        {profile && <path data-sketch-profile-hatch="true" d={profile} fill={`url(#${PROFILE_HATCH_ID})`} fillRule="evenodd" />}
        </g>
      </svg>}
  </>;
}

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
  const svgBasis = {
    viewBox: camera ? `0 0 ${camera.width} ${camera.height}` : frame.viewBox,
    preserveAspectRatio: (camera ? 'none' : 'xMidYMid meet') as 'none' | 'xMidYMid meet',
  };
  return <>
      {view.settings.points && <svg data-sketch-layer="points" {...svgBasis} style={{ ...layerStyle, zIndex: 5 }} aria-hidden="true">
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
      {view.settings.dimensions && <svg data-sketch-layer="dimensions" {...svgBasis} style={{ ...layerStyle, zIndex: 5 }}>
        <g transform={camera?.matrix}>
        <SketchDimensionAnnotations dimensions={dimensions} entities={entities} displayedIds={displayedIds}
          unitPerPixel={unitPerPixel} editable={selectionEnabled && view.dimensionEditReady} onEdit={editSketchDimension} camera={camera} />
        </g>
      </svg>}
      {view.settings.constraints && <svg data-sketch-layer="constraints" {...svgBasis} style={{ ...layerStyle, zIndex: 5 }} aria-hidden="true">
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
          {...svgBasis} style={{ ...layerStyle, zIndex: 6 }} aria-hidden="true">
          <g className="cad-sketch-snap-marker" data-snap-marker="true" transform={`translate(${sx} ${sy})`}>
            <rect x={-7 * s} y={-7 * s} width={14 * s} height={14 * s} rx={2.5 * s} className="cad-sketch-snap-halo" />
            <rect x={-4.5 * s} y={-4.5 * s} width={9 * s} height={9 * s} rx={1.2 * s} strokeWidth={1.5 * s} className="cad-sketch-snap-square" />
            <circle r={1.3 * s} className="cad-sketch-snap-dot" />
          </g>
        </svg>;
      })()}
  </>;
}

export type FusionSketchStageProps = SketchEditingStageProps & { renderModel?: CadRenderModel | null };

/** Publishes the live Sketch presentation state; moved out of the stage assembly. */
export function useSketchViewPublish(options: {
  sketch: Readonly<CadSketch>;
  projection: SketchWorkplaneProjection | null;
  entityCount: number;
  dimensionCount: number;
  constraintCount: number;
  viewport: SketchViewportState;
  snapshot: Readonly<CadSketchSolveSnapshot>;
}) {
  const { sketch, projection, entityCount, dimensionCount, constraintCount, viewport, snapshot } = options;
  useEffect(() => {
    const support = String(sketch.support);
    const supportLabel = ['XY', 'XZ', 'YZ'].includes(support) ? support : 'Плоскость грани';
    publishSketchView({
      id: sketch.id, name: sketch.name, support,
      supportLabel, planeLabel: supportLabel,
      projection: projection?.kind ?? 'stable-reference', modelContextReady: projection?.modelContextReady ?? false,
      entityCount, dimensionCount, constraintCount,
    }, viewport, snapshot);
  }, [sketch.id, sketch.name, sketch.support, entityCount, dimensionCount, constraintCount,
    viewport, projection?.kind, projection?.modelContextReady, snapshot]);
}

/** Resets the live line pointer context on command/sketch/snap setting changes. */
export function useLiveLineContextReset(options: {
  activeCommand: string | null;
  sketchId: string;
  snapEnabled: boolean;
  constructionVisible: boolean;
  reset(): void;
}) {
  const { activeCommand, sketchId, snapEnabled, constructionVisible, reset } = options;
  useEffect(() => {
    reset();
    const line = liveLineInteraction.getSnapshot();
    liveLineInteraction.setPointerContext({ point: line.to ?? [0, 0], snap: null });
  }, [activeCommand, sketchId, snapEnabled, constructionVisible, reset]);
}
