import React, { useEffect, useState, useSyncExternalStore } from 'react';
import type { CadPoint2, CadSketchEntity } from '../../contracts/document';
import type { CadSketchEntityId } from '../../contracts/ids';
import { nearestSketchEntity } from '../../application/SketchTrimExtendGeometry';
import { focusCadEditor } from '../CadKeyboardHandler';
import { SketchInteractionSurface } from '../viewport/SketchInteractionSurface';
import { sketchArcGeometry } from '../viewport/SketchArcGeometry';
import type { SketchOverlayModel } from '../viewport/SketchOverlayModel';
import type { SketchDisplayFrame, SketchViewportState } from '../viewport/SketchViewportGeometry';
import {
  activeFusionTrimExtendState,
  closeFusionTrimExtend,
  executeFusionTrimExtendPick,
  setFusionTrimExtendError,
  subscribeFusionTrimExtend,
} from './FusionTrimExtend';

export interface FusionTrimExtendLayerProps {
  model: SketchOverlayModel | null;
  frame: SketchDisplayFrame;
  viewportState: SketchViewportState;
  onViewportStateChange: React.Dispatch<React.SetStateAction<SketchViewportState>>;
  activeCommand: string | null;
}

function reportError(message: string): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('asa-live-error', { detail: message }));
  }
}

/** Fusion-style click-pick overlay for Sketch Trim/Extend; owns no geometry or history. */
export function FusionTrimExtendLayer(props: FusionTrimExtendLayerProps) {
  const state = useSyncExternalStore(
    subscribeFusionTrimExtend,
    activeFusionTrimExtendState,
    activeFusionTrimExtendState,
  );
  const [hover, setHover] = useState<CadSketchEntityId | null>(null);
  const tool = state?.tool ?? null;
  const sketchId = state?.sketchId ?? null;
  const active = Boolean(tool && sketchId && props.model?.sketchId === sketchId && props.activeCommand === null);

  useEffect(() => {
    if (!state?.tool) return;
    if (props.activeCommand !== null) closeFusionTrimExtend();
    else if (props.model && props.model.sketchId !== state.sketchId) closeFusionTrimExtend();
  }, [state?.tool, state?.sketchId, props.activeCommand, props.model?.sketchId]);

  useEffect(() => { setHover(null); }, [tool, sketchId, props.model?.sketchId, props.activeCommand]);

  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if ((event.target as Element | null)?.closest?.('.live-menu,.live-marking,.live-hole-wizard,.live-sketch-menu')) return;
      event.preventDefault();
      event.stopPropagation();
      setHover(null);
      closeFusionTrimExtend();
      focusCadEditor(document.querySelector('.cad-app'));
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [active]);

  useEffect(() => () => { closeFusionTrimExtend(); }, []);

  if (!active || !state || !tool) return null;
  const surfaceRect = typeof document === 'undefined'
    ? null
    : document.querySelector('[data-testid="cad-sketch-interaction"]')?.getBoundingClientRect();
  const renderedSize = surfaceRect ? Math.min(surfaceRect.width, surfaceRect.height) : 0;
  const touchRadius = renderedSize > 0 ? (22 * props.frame.width) / renderedSize : 0;
  const pickRadius = Math.max(props.frame.width * 0.025, touchRadius);
  const entities = props.model!.entities;
  const hoverEntity = hover ? entities.find(entity => entity.id === hover) ?? null : null;

  const handleMove = (point: CadPoint2) => {
    if (state.busy) return;
    const hit = nearestSketchEntity(entities, point, pickRadius);
    const next = hit ? hit.entity.id : null;
    setHover(previous => previous === next ? previous : next);
  };

  const handlePoint = async (point: CadPoint2) => {
    if (state.busy) return;
    const hit = nearestSketchEntity(entities, point, pickRadius);
    if (!hit) {
      const message = tool === 'trim' ? 'Укажите участок кривой для обрезки' : 'Укажите кривую у нужного конца';
      setFusionTrimExtendError(message);
      reportError(message);
      return;
    }
    setHover(null);
    try {
      const result = await executeFusionTrimExtendPick(hit.entity.id, hit.point);
      if (result && !result.ok) reportError(result.error?.message ?? 'Не удалось выполнить операцию');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setFusionTrimExtendError(message);
      reportError(message);
    }
  };

  const statusText = state.busy
    ? `${tool === 'trim' ? 'Обрезать' : 'Продлить'} · выполняется…`
    : state.error
      ? `${tool === 'trim' ? 'Обрезать' : 'Продлить'} · ${state.error}`
      : state.notice
        ? state.notice
        : tool === 'trim'
          ? 'Обрезать · щёлкните участок кривой; Esc — завершить'
          : 'Продлить · щёлкните кривую у нужного конца; Esc — завершить';

  return (
    <>
      <SketchInteractionSurface
        frame={props.frame}
        viewportState={props.viewportState}
        onViewportStateChange={props.onViewportStateChange}
        active
        committing={state.busy}
        tool={tool === 'trim' ? 'sketch.trim' : 'sketch.extend'}
        ariaLabel={tool === 'trim' ? 'Обрезать элемент эскиза' : 'Продлить элемент эскиза'}
        dataAttributes={{
          'data-trim-extend-tool': tool,
          'data-trim-extend-sketch': state.sketchId ?? '',
          'data-trim-extend-busy': state.busy ? 'true' : 'false',
          'data-trim-extend-hover-id': hover ?? '',
        }}
        onPointMove={handleMove}
        onPoint={handlePoint}
      >
        {hoverEntity && <HoverHighlight entity={hoverEntity} />}
      </SketchInteractionSurface>
      <div
        role={state.error ? 'alert' : 'status'}
        aria-live={state.error ? 'assertive' : 'polite'}
        data-testid="fusion-trim-extend-status"
        data-trim-extend-tool={tool}
        data-trim-extend-error={state.error ? 'true' : 'false'}
        data-trim-extend-notice={state.notice ?? ''}
        style={{
          position: 'absolute', zIndex: 8, left: '50%', top: 10, transform: 'translateX(-50%)',
          maxWidth: 'calc(100% - 24px)', boxSizing: 'border-box', padding: '6px 10px', borderRadius: 4,
          border: `1px solid ${state.error ? '#d9534f' : '#c3cacf'}`,
          background: state.error ? '#fff1f0' : '#f7fafc',
          color: state.error ? '#9b1c1c' : '#2f3b42',
          fontSize: 12, lineHeight: 1.35, boxShadow: '0 1px 4px rgba(0,0,0,.12)',
          pointerEvents: 'none', textAlign: 'center',
        }}
      >
        {statusText}
      </div>
    </>
  );
}

function HoverHighlight({ entity }: { entity: CadSketchEntity }) {
  const style: React.CSSProperties = {
    fill: 'none', stroke: '#e07a1f', strokeWidth: 3.5, pointerEvents: 'none',
    strokeLinecap: 'round', strokeLinejoin: 'round',
  };
  if (entity.type === 'line') {
    return <line data-trim-extend-highlight={entity.id} x1={entity.data.from[0]} y1={-entity.data.from[1]}
      x2={entity.data.to[0]} y2={-entity.data.to[1]} style={style} vectorEffect="non-scaling-stroke" />;
  }
  if (entity.type === 'circle') {
    return <circle data-trim-extend-highlight={entity.id} cx={entity.data.center[0]} cy={-entity.data.center[1]}
      r={entity.data.diameter / 2} style={style} vectorEffect="non-scaling-stroke" />;
  }
  if (entity.type === 'arc') {
    const geometry = sketchArcGeometry(entity.data.center, entity.data.radius, entity.data.startAngle, entity.data.endAngle);
    return geometry
      ? <path data-trim-extend-highlight={entity.id} d={geometry.path} style={style} vectorEffect="non-scaling-stroke" />
      : null;
  }
  return null;
}
