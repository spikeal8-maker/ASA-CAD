import React, { useRef } from 'react';
import type { CadPoint2, CadSketchEntity } from '../../contracts/document';
import type { CadSketchEntityId } from '../../contracts/ids';
import { sketchArcGeometry } from './SketchArcGeometry';
import type { SketchOverlayModel } from './SketchOverlayModel';
import { useSketchCameraPresentationValue, useSketchPointerMapping } from '../fusion/useSketchCameraPresentation';
import { useSketchViewportFrame } from './SketchViewportFrameContext';
import { screenPointToSketchPoint } from './SketchViewportGeometry';
import './sketch-selection.css';

// Give Chromium a clickable target on the SVG itself. Otherwise a touch near the
// tree can snap to its search field. Selection already ran on pointerup.
const consumeSketchClick = (event: React.MouseEvent<SVGElement>) => event.stopPropagation();

export interface SketchSelectionLayerProps {
  model: SketchOverlayModel | null;
  enabled: boolean;
  selectedEntityId: CadSketchEntityId | null;
  draggingEntityId?: CadSketchEntityId | null;
  onEntitySelect(entityId: CadSketchEntityId): void;
  onEntityDragStart?(entityId: CadSketchEntityId, point: CadPoint2): boolean;
  onEntityDragMove?(point: CadPoint2): void;
  onEntityDragEnd?(point: CadPoint2): void | Promise<unknown>;
  onEntityDragCancel?(): void;
}

/** Stable-ID Sketch selection/drag hit targets; visible solver geometry stays read-only. */
export function SketchSelectionLayer(props: SketchSelectionLayerProps) {
  const frame = useSketchViewportFrame();
  // A06 gate: selection/drag input needs a live inverse-ready actual camera;
  // a rejected release cancels the drag; KOMPAS/legacy stages unaffected.
  const presentation = useSketchCameraPresentationValue();
  const camera = presentation.mode === 'camera' && presentation.ready ? presentation : null;
  const pointer = useSketchPointerMapping();
  const gated = presentation.mode === 'camera' && !pointer.ready;
  const dragPointerRef = useRef<number | null>(null);
  /** Entity the pointer went down on: a release that finishes a drawing tool must not select. */
  const pressedRef = useRef<CadSketchEntityId | null>(null);
  const pressedProfile = useRef<{ id: number; entity: CadSketchEntityId; x: number; y: number } | null>(null);
  const circles = React.useMemo(() => props.model?.entities.filter(e => e.type === 'circle')
    .sort((a,b) => b.data.diameter - a.data.diameter) ?? [], [props.model?.entities]);
  if (!props.model) return null;

  const pointFromEvent = (event: React.PointerEvent<SVGElement>): CadPoint2 | null => {
    if (presentation.mode === 'legacy') {
      const svg = event.currentTarget.ownerSVGElement;
      if (!svg) return null;
      const rect = svg.getBoundingClientRect();
      return screenPointToSketchPoint(
        frame,
        { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
        event.clientX,
        event.clientY,
      );
    }
    return pointer.pointFromClient(event.clientX, event.clientY);
  };

  const pointerDown = (entityId: CadSketchEntityId) => (event: React.PointerEvent<SVGElement>) => {
    if (!props.enabled || (event.button !== 0 && event.pointerType !== 'touch')) return;
    const point = pointFromEvent(event);
    if (!point) return;
    pressedRef.current = entityId;
    if (props.selectedEntityId !== entityId || !props.onEntityDragStart) return;
    if (!props.onEntityDragStart(entityId, point)) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragPointerRef.current = event.pointerId;
  };

  const pointerMove = (event: React.PointerEvent<SVGElement>) => {
    if (dragPointerRef.current !== event.pointerId || !props.onEntityDragMove) return;
    const point = pointFromEvent(event);
    if (!point) return;
    event.preventDefault();
    event.stopPropagation();
    props.onEntityDragMove(point);
  };

  const finishDrag = (event: React.PointerEvent<SVGElement>) => {
    if (dragPointerRef.current !== event.pointerId) return false;
    const point = pointFromEvent(event);
    event.preventDefault();
    event.stopPropagation();
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture?.(event.pointerId);
    }
    dragPointerRef.current = null;
    pressedRef.current = null;
    if (point && props.onEntityDragEnd) void props.onEntityDragEnd(point);
    else props.onEntityDragCancel?.();
    return true;
  };

  const cancelDrag = (event: React.PointerEvent<SVGElement>) => {
    if (dragPointerRef.current !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    dragPointerRef.current = null;
    pressedRef.current = null;
    props.onEntityDragCancel?.();
  };

  return (
    <svg
      className="cad-sketch-selection-layer"
      data-testid="cad-sketch-selection-layer"
      data-selection-enabled={props.enabled ? 'true' : 'false'}
      data-selected-sketch-entity-id={props.selectedEntityId ?? ''}
      data-dragging-sketch-entity-id={props.draggingEntityId ?? ''}
      data-presentation-gated={gated ? 'true' : 'false'}
      data-view-box={frame.viewBox}
      viewBox={camera ? `0 0 ${camera.width} ${camera.height}` : frame.viewBox}
      preserveAspectRatio={camera ? 'none' : 'xMidYMid meet'}
      aria-hidden="true"
    >
      <g transform={camera?.matrix}>
      {/* Back-to-front fills give nested circles to the smaller profile. Every stroke,
          including intersecting segments, stays above them. A fill tap never starts a drag. */}
      {props.enabled && !gated && circles.map(({id,data}) => (
        <circle key={id} onClick={consumeSketchClick} className="cad-sketch-profile-hit" data-sketch-profile-id={id}
          cx={data.center[0]} cy={-data.center[1]} r={data.diameter/2}
          onPointerDown={event => {
            pressedProfile.current = event.isPrimary && event.button === 0 && pointFromEvent(event)
              ? { id:event.pointerId, entity:id, x:event.clientX, y:event.clientY } : null;
          }}
          onPointerCancel={() => { pressedProfile.current = null; }}
          onPointerUp={event => {
            const press = pressedProfile.current;
            pressedProfile.current = null;
            if (!press || press.id !== event.pointerId || press.entity !== id ||
                Math.hypot(event.clientX - press.x,event.clientY - press.y) > 6 || !pointFromEvent(event)) return;
            event.stopPropagation();
            props.onEntitySelect(id);
          }}
        />
      ))}
      {props.model.entities.map((entity) => (
        <React.Fragment key={entity.id}>
          {props.selectedEntityId === entity.id && renderGeometry(
            entity,
            `cad-sketch-selection-highlight selected${props.draggingEntityId === entity.id ? ' dragging' : ''}`,
            { 'data-sketch-entity-id': entity.id },
            props.model?.spans?.get(entity.id)?.path,
          )}
          {renderGeometry(
            entity,
            'cad-sketch-selection-hit-target',
            { 'data-sketch-select-id': entity.id },
            props.model?.spans?.get(entity.id)?.path,
            {
              onClick: props.enabled && !gated ? consumeSketchClick : undefined,
              onPointerDown: pointerDown(entity.id),
              onPointerMove: pointerMove,
              onPointerUp: (event) => {
                if (finishDrag(event)) return;
                if (!props.enabled) return;
                if (event.button !== 0 && event.pointerType !== 'touch') return;
                if (pressedRef.current !== entity.id) return;
                pressedRef.current = null;
                if (!pointFromEvent(event)) return;
                event.stopPropagation();
                props.onEntitySelect(entity.id);
              },
              onPointerCancel: cancelDrag,
            },
          )}
        </React.Fragment>
      ))}
      </g>
    </svg>
  );
}

type GeometryPointerHandlers = {
  onClick?: React.MouseEventHandler<SVGElement>;
  onPointerDown?: (event: React.PointerEvent<SVGElement>) => void;
  onPointerMove?: (event: React.PointerEvent<SVGElement>) => void;
  onPointerUp?: (event: React.PointerEvent<SVGElement>) => void;
  onPointerCancel?: (event: React.PointerEvent<SVGElement>) => void;
};

function renderGeometry(
  entity: CadSketchEntity,
  className: string,
  data: Record<string, string>,
  path?: string,
  handlers: GeometryPointerHandlers = {},
) {
  const common = { className, ...data, vectorEffect: 'non-scaling-stroke' as const, ...handlers };
  if (path) return <path {...common} d={path} fill="none" />;
  switch (entity.type) {
    case 'line':
      return <line {...common} x1={entity.data.from[0]} y1={-entity.data.from[1]} x2={entity.data.to[0]} y2={-entity.data.to[1]} />;
    case 'circle':
      return <circle {...common} cx={entity.data.center[0]} cy={-entity.data.center[1]} r={entity.data.diameter / 2} fill="none" />;
    case 'arc': {
      const geometry = sketchArcGeometry(entity.data.center, entity.data.radius, entity.data.startAngle, entity.data.endAngle);
      return geometry ? <path {...common} d={geometry.path} fill="none" /> : null;
    }
  }
}
