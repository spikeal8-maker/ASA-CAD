import React, { useSyncExternalStore } from 'react';
import type { CadPoint2 } from '../contracts/document';
import type { SketchLineDraft } from './useSketchLineTool';
import type { SketchCircleDraft } from './useSketchCircleTool';
import type { SketchArcDraft } from './useSketchArcTool';
import type { SketchRectangleDraft } from './useSketchRectangleTool';
import { SketchLineInteractionLayer } from './viewport/SketchLineInteractionLayer';
import { SketchCircleInteractionLayer } from './viewport/SketchCircleInteractionLayer';
import { SketchArcInteractionLayer } from './viewport/SketchArcInteractionLayer';
import { SketchRectangleInteractionLayer } from './viewport/SketchRectangleInteractionLayer';
import { SketchAnnotations } from './construction/SketchAnnotations';
import { ShapeLayer } from './sketchShapes/ShapeLayer';
import {
  SketchAngularDimensionInteractionLayer, SketchCoincidentInteractionLayer, SketchParallelInteractionLayer,
  SketchPerpendicularInteractionLayer, SketchEqualInteractionLayer,
} from './viewport/SketchCoincidentInteractionLayer';
import { SketchTangentInteractionLayer } from './viewport/SketchTangentInteractionLayer';
import { SketchConcentricInteractionLayer } from './viewport/SketchConcentricInteractionLayer';
import { SketchSymmetryInteractionLayer } from './viewport/SketchSymmetryInteractionLayer';
import { SketchPointOnCurveInteractionLayer } from './viewport/SketchPointOnCurveInteractionLayer';
import type { SketchOverlayModel } from './viewport/SketchOverlayModel';
import type { SketchDisplayFrame, SketchViewportState } from './viewport/SketchViewportGeometry';
import { sketchArcGeometry } from './viewport/SketchArcGeometry';
import { activeFusionOffsetState, subscribeFusionOffset } from './fusion/FusionOffset';
import { useSketchCameraPresentationValue } from './fusion/useSketchCameraPresentation';
import { FusionTrimExtendLayer } from './fusion/FusionTrimExtendLayer';
import { FusionSketchFilletLayer } from './fusion/FusionSketchFilletLayer';

export interface SketchDirectToolLayersProps {
  snapPoint?(point:CadPoint2): CadPoint2;
  model: SketchOverlayModel | null;
  frame: SketchDisplayFrame;
  viewportState: SketchViewportState;
  onViewportStateChange: React.Dispatch<React.SetStateAction<SketchViewportState>>;
  activeCommand: string | null;
  lineDraft: SketchLineDraft;
  lineCommitting: boolean;
  onLineMove(point: CadPoint2): void;
  onLinePoint(point: CadPoint2): void | Promise<void>;
  rectangleDraft: SketchRectangleDraft;
  rectangleCommitting: boolean;
  onRectangleMove(point: CadPoint2): void;
  onRectanglePoint(point: CadPoint2): void | Promise<void>;
  circleDraft: SketchCircleDraft;
  circleCommitting: boolean;
  onCircleMove(point: CadPoint2): void;
  onCirclePoint(point: CadPoint2): void | Promise<void>;
  arcDraft: SketchArcDraft;
  arcCommitting: boolean;
  onArcMove(point: CadPoint2): void;
  onArcPoint(point: CadPoint2): void | Promise<void>;
}

/** Presentation-only composition for direct Sketch geometry/constraint tools. */
export function SketchDirectToolLayers(props: SketchDirectToolLayersProps) {
  const common = {
    model: props.model,
    frame: props.frame,
    viewportState: props.viewportState,
    onViewportStateChange: props.onViewportStateChange,
  };
  return (
    <>
      <SketchAnnotations frame={props.frame} id={props.model?.sketchId}/>
      <ShapeLayer {...common} activeCommand={props.activeCommand} snapPoint={props.snapPoint} />
      <SketchOffsetPreviewLayer frame={props.frame} sketchId={props.model?.sketchId ?? null} />
      <FusionTrimExtendLayer
        model={props.model}
        frame={props.frame}
        viewportState={props.viewportState}
        onViewportStateChange={props.onViewportStateChange}
        activeCommand={props.activeCommand}
      />
      <FusionSketchFilletLayer
        model={props.model}
        frame={props.frame}
        viewportState={props.viewportState}
        onViewportStateChange={props.onViewportStateChange}
        activeCommand={props.activeCommand}
      />
      <SketchLineInteractionLayer
        {...common}
        active={props.activeCommand === 'sketch.line'}
        draft={props.lineDraft}
        committing={props.lineCommitting}
        onPointMove={props.onLineMove}
        onPoint={props.onLinePoint}
      />
      <SketchRectangleInteractionLayer
        {...common}
        active={props.activeCommand === 'sketch.rectangle'}
        draft={props.rectangleDraft}
        committing={props.rectangleCommitting}
        onPointMove={props.onRectangleMove}
        onPoint={props.onRectanglePoint}
      />
      <SketchCircleInteractionLayer
        {...common}
        active={props.activeCommand === 'sketch.circle'}
        draft={props.circleDraft}
        committing={props.circleCommitting}
        onPointMove={props.onCircleMove}
        onPoint={props.onCirclePoint}
      />
      <SketchArcInteractionLayer
        {...common}
        active={props.activeCommand === 'sketch.arc'}
        draft={props.arcDraft}
        committing={props.arcCommitting}
        onPointMove={props.onArcMove}
        onPoint={props.onArcPoint}
      />
      <SketchCoincidentInteractionLayer {...common} active={props.activeCommand === 'constraint.coincident'} />
      <SketchParallelInteractionLayer {...common} active={props.activeCommand === 'constraint.parallel'} />
      <SketchPerpendicularInteractionLayer {...common} active={props.activeCommand === 'constraint.perpendicular'} />
      <SketchEqualInteractionLayer {...common} active={props.activeCommand === 'constraint.equal'} />
      <SketchAngularDimensionInteractionLayer {...common} active={props.activeCommand === 'dimension.angular'} />
      <SketchSymmetryInteractionLayer {...common} active={props.activeCommand === 'constraint.symmetric'} />
      <SketchPointOnCurveInteractionLayer {...common} active={props.activeCommand === 'constraint.pointOnCurve'} />
      <SketchTangentInteractionLayer {...common} active={props.activeCommand === 'constraint.tangent'} />
      <SketchConcentricInteractionLayer {...common} active={props.activeCommand === 'constraint.concentric'} />
    </>
  );
}

/** Transient derived overlay for the Fusion Offset tool; never persisted or interactive. */
function SketchOffsetPreviewLayer({ frame, sketchId }: { frame: SketchDisplayFrame; sketchId: string | null }) {
  const offset = useSyncExternalStore(subscribeFusionOffset, activeFusionOffsetState, activeFusionOffsetState);
  const presentation = useSketchCameraPresentationValue();
  const camera = presentation.mode === 'camera' && presentation.ready ? presentation : null;
  if (!offset?.preview || offset.busy || !sketchId || offset.sketchId !== sketchId) return null;
  const entity = offset.preview;
  const geometry = entity.type === 'arc'
    ? sketchArcGeometry(entity.data.center, entity.data.radius, entity.data.startAngle, entity.data.endAngle)
    : null;
  return <svg className="cad-sketch-offset-preview" data-testid="sketch-offset-preview"
    data-offset-preview-type={entity.type} data-offset-preview-sketch={offset.sketchId}
    viewBox={camera ? `0 0 ${camera.width} ${camera.height}` : frame.viewBox}
    preserveAspectRatio={camera ? 'none' : 'xMidYMid meet'} aria-hidden="true"
    style={{ position: 'absolute', inset: 0, zIndex: 4, width: '100%', height: '100%', pointerEvents: 'none', overflow: 'hidden' }}>
    <g transform={camera?.matrix} fill="none" stroke="#d9822b" strokeWidth={1.6} strokeDasharray="6 4"
      strokeLinecap="round" strokeLinejoin="round">
      {entity.type === 'line' && <line data-offset-preview-geometry="line"
        x1={entity.data.from[0]} y1={-entity.data.from[1]} x2={entity.data.to[0]} y2={-entity.data.to[1]}
        vectorEffect="non-scaling-stroke" />}
      {entity.type === 'circle' && <circle data-offset-preview-geometry="circle"
        cx={entity.data.center[0]} cy={-entity.data.center[1]} r={entity.data.diameter / 2}
        vectorEffect="non-scaling-stroke" />}
      {entity.type === 'arc' && geometry && <path data-offset-preview-geometry="arc" d={geometry.path}
        vectorEffect="non-scaling-stroke" />}
    </g>
  </svg>;
}
