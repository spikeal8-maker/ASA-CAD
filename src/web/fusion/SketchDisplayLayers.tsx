import { useEffect } from 'react';
import type { CadSketch } from '../../contracts/document';
import type { CadRenderModel } from '../../contracts/render';
import type { SketchEditingStageProps } from '../SketchEditingStage';
import type { SketchViewportState } from '../viewport/SketchViewportGeometry';
import type { SketchWorkplaneProjection } from '../viewport/SketchWorkplaneProjection';
import { liveLineInteraction } from './LiveLineInteraction';
import { publishSketchView, type SketchViewSnapshot } from './sketchView';
import type { CadSketchSolveSnapshot } from '../../application/SketchSolveSession';

export {
  cameraPresentationData, SketchCameraPresentationProvider, useSketchCameraStage,
} from './SketchCameraStage';
export { SketchGridLayers } from './SketchGridLayers';
export { SketchAnnotationLayers } from './SketchAnnotationLayers';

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
  const normal = projection?.modelContextReady ? projection.normal : undefined;
  useEffect(() => {
    const support = String(sketch.support);
    const supportLabel = ['XY', 'XZ', 'YZ'].includes(support) ? support : 'Плоскость грани';
    publishSketchView({
      id: sketch.id, name: sketch.name, support,
      supportLabel, planeLabel: supportLabel, normal,
      projection: projection?.kind ?? 'stable-reference', modelContextReady: projection?.modelContextReady ?? false,
      entityCount, dimensionCount, constraintCount,
    }, viewport, snapshot);
  }, [sketch.id, sketch.name, sketch.support, entityCount, dimensionCount, constraintCount,
    viewport, projection?.kind, projection?.modelContextReady, normal, snapshot]);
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
