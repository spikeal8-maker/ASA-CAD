import React, { useEffect, useState, useSyncExternalStore } from 'react';
import type { CadPoint2, CadSketchEntity, CadSketchLineData } from '../../contracts/document';
import type { CadSketchEntityId } from '../../contracts/ids';
import { nearestSketchEntity } from '../../application/SketchTrimExtendGeometry';
import type { SketchFilletGeometry } from '../../application/SketchFilletGeometry';
import { focusCadEditor } from '../CadKeyboardHandler';
import { SketchInteractionSurface } from '../viewport/SketchInteractionSurface';
import { sketchArcGeometry } from '../viewport/SketchArcGeometry';
import type { SketchOverlayModel } from '../viewport/SketchOverlayModel';
import type { SketchDisplayFrame, SketchViewportState } from '../viewport/SketchViewportGeometry';
import {
  activeFusionSketchFilletState, closeFusionSketchFillet, pickFusionSketchFilletEntity,
  setFusionSketchFilletError, subscribeFusionSketchFillet,
} from './FusionSketchFillet';

export interface FusionSketchFilletLayerProps {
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

/** Fusion-style two-line pick and tangent preview overlay for Sketch Fillet. */
export function FusionSketchFilletLayer(props: FusionSketchFilletLayerProps) {
  const state = useSyncExternalStore(
    subscribeFusionSketchFillet,
    activeFusionSketchFilletState,
    activeFusionSketchFilletState,
  );
  const [hover, setHover] = useState<CadSketchEntityId | null>(null);
  const active = Boolean(state?.open && state.sketchId && props.model?.sketchId === state.sketchId
    && props.activeCommand === null);

  useEffect(() => {
    if (!state?.open) return;
    if (props.activeCommand !== null) closeFusionSketchFillet();
    else if (props.model && props.model.sketchId !== state.sketchId) closeFusionSketchFillet();
  }, [state?.open, state?.sketchId, props.activeCommand, props.model?.sketchId]);

  useEffect(() => { setHover(null); }, [state?.sketchId, props.model?.sketchId, props.activeCommand]);

  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if ((event.target as Element | null)?.closest?.('.live-menu,.live-marking,.live-hole-wizard,.live-sketch-menu')) return;
      event.preventDefault();
      event.stopPropagation();
      setHover(null);
      closeFusionSketchFillet();
      focusCadEditor(document.querySelector('.cad-app'));
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [active]);

  useEffect(() => () => { closeFusionSketchFillet(); }, []);

  if (!active || !state) return null;
  const surfaceRect = typeof document === 'undefined'
    ? null
    : document.querySelector('[data-testid="cad-sketch-interaction"]')?.getBoundingClientRect();
  const renderedSize = surfaceRect ? Math.min(surfaceRect.width, surfaceRect.height) : 0;
  const touchRadius = renderedSize > 0 ? (22 * props.frame.width) / renderedSize : 0;
  const pickRadius = Math.max(props.frame.width * 0.025, touchRadius);
  const entities = props.model!.entities;
  const lines = entities.filter(entity => entity.type === 'line');
  const hoverEntity = hover ? lines.find(entity => entity.id === hover) ?? null : null;
  const firstEntity = state.firstEntityId ? lines.find(entity => entity.id === state.firstEntityId) ?? null : null;
  const secondEntity = state.secondEntityId ? lines.find(entity => entity.id === state.secondEntityId) ?? null : null;

  const handleMove = (point: CadPoint2) => {
    if (state.busy) return;
    const hit = nearestSketchEntity(entities, point, pickRadius);
    const next = hit?.entity.type === 'line' ? hit.entity.id : null;
    setHover(previous => previous === next ? previous : next);
  };

  const handlePoint = (point: CadPoint2) => {
    if (state.busy) return;
    const hit = nearestSketchEntity(entities, point, pickRadius);
    if (!hit) {
      const message = 'Укажите отрезок эскиза';
      setFusionSketchFilletError(message);
      reportError(message);
      return;
    }
    if (hit.entity.type !== 'line') {
      const message = 'Скругление поддерживает только два отрезка';
      setFusionSketchFilletError(message);
      reportError(message);
      return;
    }
    setHover(null);
    if (!pickFusionSketchFilletEntity(hit.entity.id)) {
      const message = 'Не удалось выбрать отрезок эскиза';
      setFusionSketchFilletError(message);
      reportError(message);
    }
  };

  const statusText = state.busy
    ? 'Скругление · выполняется…'
    : state.error
      ? `Скругление · ${state.error}`
      : state.preview
        ? `Скругление R${Number(state.radius.toFixed(4))} · нажмите ОК или Enter`
        : state.firstEntityId
          ? 'Скругление · выберите второй отрезок; Esc — отменить'
          : 'Скругление · выберите два отрезка; Esc — отменить';

  return (
    <>
      <SketchInteractionSurface
        frame={props.frame}
        viewportState={props.viewportState}
        onViewportStateChange={props.onViewportStateChange}
        active
        committing={state.busy}
        tool="sketch.fillet"
        ariaLabel="Скругление эскиза"
        dataAttributes={{
          'data-fillet-sketch': state.sketchId ?? '',
          'data-fillet-busy': state.busy ? 'true' : 'false',
          'data-fillet-hover-id': hover ?? '',
          'data-fillet-first-id': state.firstEntityId ?? '',
          'data-fillet-second-id': state.secondEntityId ?? '',
          'data-fillet-preview': state.preview ? 'true' : 'false',
        }}
        onPointMove={handleMove}
        onPoint={handlePoint}
      >
        {firstEntity && <SelectedLine entity={firstEntity} slot="first" />}
        {secondEntity && <SelectedLine entity={secondEntity} slot="second" />}
        {hoverEntity && <HoverLine entity={hoverEntity} />}
        {state.preview && <FilletPreview geometry={state.preview} />}
      </SketchInteractionSurface>
      <div
        role={state.error ? 'alert' : 'status'}
        aria-live={state.error ? 'assertive' : 'polite'}
        data-testid="fusion-sketch-fillet-status"
        data-fillet-error={state.error ? 'true' : 'false'}
        data-fillet-busy={state.busy ? 'true' : 'false'}
        data-fillet-first-id={state.firstEntityId ?? ''}
        data-fillet-second-id={state.secondEntityId ?? ''}
        data-fillet-preview={state.preview ? 'true' : 'false'}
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

function lineHighlightStyle(color: string): React.CSSProperties {
  return {
    fill: 'none', stroke: color, strokeWidth: 3.5, pointerEvents: 'none',
    strokeLinecap: 'round', strokeLinejoin: 'round',
  };
}

function lineProps(entity: CadSketchEntity) {
  if (entity.type !== 'line') return null;
  return {
    x1: entity.data.from[0], y1: -entity.data.from[1],
    x2: entity.data.to[0], y2: -entity.data.to[1],
  };
}

function HoverLine({ entity }: { entity: CadSketchEntity }) {
  const props = lineProps(entity);
  if (!props) return null;
  return <line data-fillet-highlight={entity.id} {...props} style={lineHighlightStyle('#e07a1f')} vectorEffect="non-scaling-stroke" />;
}

function SelectedLine({ entity, slot }: { entity: CadSketchEntity; slot: 'first' | 'second' }) {
  const props = lineProps(entity);
  if (!props) return null;
  return <line data-fillet-selected={slot} data-fillet-selected-id={entity.id} {...props}
    style={lineHighlightStyle('#1f8fc7')} vectorEffect="non-scaling-stroke" />;
}

function FilletPreview({ geometry }: { geometry: SketchFilletGeometry }) {
  const arc = sketchArcGeometry(geometry.arc.center, geometry.arc.radius,
    geometry.arc.startAngle, geometry.arc.endAngle);
  return (
    <g data-fillet-preview-group="true" style={{ pointerEvents: 'none' }}>
      {geometry.lines.map((line, index) => (
        <PreviewLine key={line.entityId} data={line.data} slot={index === 0 ? 'first' : 'second'} />
      ))}
      {arc && <path data-fillet-preview-arc="true" d={arc.path} fill="none" stroke="#d9822b"
        strokeWidth={1.8} strokeDasharray="6 4" strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
    </g>
  );
}

function PreviewLine({ data, slot }: { data: CadSketchLineData; slot: 'first' | 'second' }) {
  return <line data-fillet-preview-line={slot} x1={data.from[0]} y1={-data.from[1]}
    x2={data.to[0]} y2={-data.to[1]} fill="none" stroke="#d9822b" strokeWidth={1.8}
    strokeDasharray="6 4" strokeLinecap="round" vectorEffect="non-scaling-stroke" />;
}
