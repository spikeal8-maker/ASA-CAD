import React, { useContext, useLayoutEffect, useMemo } from 'react';
import type { SketchEditingStageProps } from '../SketchEditingStage';
import { sketchDisplayFrame, type SketchViewportState } from '../viewport/SketchViewportGeometry';
import { resolveSketchWorkplaneProjection } from '../viewport/SketchWorkplaneProjection';
import { projectSupport } from './projectSupport';

export const SupportFit = React.createContext<React.MutableRefObject<(() => void) | null> | null>(null);

export function useKompasSupportView({document, activeSketch, renderModel}: SketchEditingStageProps,
  viewport: SketchViewportState, setViewport: (state:SketchViewportState) => void) {
  const reset = useContext(SupportFit);
  const projection = useMemo(() => resolveSketchWorkplaneProjection(activeSketch.support, document, renderModel),
    [activeSketch.support, document.stableReferences, renderModel]);
  const face = useMemo(() => projection.kind === 'stable-reference' && projection.modelContextReady && renderModel
    ? projectSupport(renderModel, projection) : null, [projection, renderModel]);
  // Preserve a manual zoom or pan when geometry is edited on this same support.
  useLayoutEffect(() => {
    if (face) setViewport(face.fit);
  }, [activeSketch.id, Boolean(face)]);
  useLayoutEffect(() => {
    if (!reset || !face) return;
    reset.current = () => setViewport(face.fit);
    return () => { reset.current = null; };
  }, [reset, face]);
  const frame = sketchDisplayFrame(viewport);
  const supportLayer = face && (
    <svg data-testid="kompas-sketch-support" aria-label="Опорная грань эскиза"
      viewBox={frame.viewBox} preserveAspectRatio="xMidYMid meet"
      style={{position:'absolute', inset:0, width:'100%', height:'100%', pointerEvents:'none', zIndex:1}}>
      {face.paths.map((path,index) => <path key={index} d={path} fillRule="evenodd"
        fill="#7799af" fillOpacity=".25" stroke="var(--k-menu-text,#465d6d)" strokeWidth="1.35"
        strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}
    </svg>
  );
  return {frame, projection, supportLayer};
}
