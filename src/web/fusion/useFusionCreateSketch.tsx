import React, { useEffect, useRef, useState } from 'react';
import type { CadPlaneName } from '../../contracts/commands';
import type { CadPartDocument } from '../../contracts/document';
import type { CadViewportPick } from '../../contracts/render';
import type { DocumentTreeProps } from '../DocumentTree';
import type { ParameterPanelProps } from '../ParameterPanel';
import type { PartModelStageProps } from '../PartModelStage';
import { clearPartSketchSelection } from '../PartSketchSelection';

type CreateIntent = { plane: CadPlaneName } | { pick: CadViewportPick };

function samePick(a: CadViewportPick, b: CadViewportPick): boolean {
  return a.kind === b.kind && a.meshId === b.meshId && a.faceIndex === b.faceIndex
    && a.sourceFeatureId === b.sourceFeatureId
    && a.point[0] === b.point[0] && a.point[1] === b.point[1] && a.point[2] === b.point[2];
}

/**
 * Fusion-native Create Sketch: choosing a plane or a face immediately creates
 * and enters the sketch, without a dialog or OK step. Selection callbacks stay
 * the shared Part selection; this hook only remembers the user's click and
 * commits once the rendered selection reflects it, so the command always sees
 * its own plane/face.
 */
export function useFusionCreateSketch(
  activeCommand: string | null | undefined,
  params: ParameterPanelProps | null,
  treeContent: React.ReactNode,
  modelContent: React.ReactNode,
  part: Readonly<CadPartDocument> | null,
  activeSketchId: string | null,
) {
  const active = activeCommand === 'part.sketch.create';
  const [intent, setIntent] = useState<CreateIntent | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    if (active || activeSketchId) clearPartSketchSelection(part);
  }, [active, activeSketchId, part?.documentId]);

  useEffect(() => {
    if (active) return;
    busy.current = false;
    setIntent(null);
  }, [active, part?.documentId]);

  useEffect(() => {
    if (!active || !intent || !params || busy.current) return;
    if ('plane' in intent) {
      if (params.requiresFaceSelection || params.sketchPlane !== intent.plane) return;
    } else {
      const pick = params.selectedPick;
      if (!pick || pick.kind !== 'face' || !samePick(pick, intent.pick)) return;
    }
    busy.current = true;
    setIntent(null);
    void Promise.resolve(params.onCreateSketch()).catch(() => undefined).finally(() => { busy.current = false; });
  }, [active, intent, params]);

  const request = (next: CreateIntent) => {
    if (active && !busy.current) setIntent(next);
  };

  let tree = treeContent;
  if (active && React.isValidElement<DocumentTreeProps>(treeContent)) {
    const base = treeContent.props.onSelectPlane;
    tree = React.cloneElement(treeContent, {
      onSelectPlane: (plane: CadPlaneName) => {
        base?.(plane);
        request({ plane });
      },
    });
  }

  let model = modelContent;
  if (active && React.isValidElement<PartModelStageProps>(modelContent)) {
    const base = modelContent.props;
    model = React.cloneElement(modelContent, {
      onPick: (pick: CadViewportPick) => {
        base.onPick?.(pick);
        if (pick.kind === 'face') request({ pick });
      },
      onPlaneSelect: (plane: CadPlaneName) => {
        base.onPlaneSelect?.(plane);
        request({ plane });
      },
    });
  }

  return { treeContent: tree, modelContent: model };
}
