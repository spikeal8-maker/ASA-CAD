import React, { useEffect, useRef, useState } from 'react';
import type { CadPlaneName } from '../../contracts/commands';
import type { CadPartDocument } from '../../contracts/document';
import type { DocumentTreeProps } from '../DocumentTree';
import type { ParameterPanelProps } from '../ParameterPanel';
import type { PartModelStageProps } from '../PartModelStage';
import { clearPartSketchSelection } from '../PartSketchSelection';

/** Datum planes can be chosen from the tree or the model. Face selection
 * and capture are shared with KOMPAS in useSketchSupport. */
export function useFusionCreateSketch(
  activeCommand: string | null | undefined,
  params: ParameterPanelProps | null,
  treeContent: React.ReactNode,
  modelContent: React.ReactNode,
  part: Readonly<CadPartDocument> | null,
  activeSketchId: string | null,
) {
  const active = activeCommand === 'part.sketch.create';
  const [intent, setIntent] = useState<CadPlaneName | null>(null);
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
    if (params.requiresFaceSelection || params.sketchPlane !== intent) return;
    busy.current = true;
    setIntent(null);
    void Promise.resolve(params.onCreateSketch()).catch(() => undefined).finally(() => { busy.current = false; });
  }, [active, intent, params]);

  const request = (next: CadPlaneName) => {
    if (active && !busy.current) setIntent(next);
  };

  let tree = treeContent;
  if (active && React.isValidElement<DocumentTreeProps>(treeContent)) {
    const base = treeContent.props.onSelectPlane;
    tree = React.cloneElement(treeContent, {
      onSelectPlane: (plane: CadPlaneName) => {
        base?.(plane);
        request(plane);
      },
    });
  }

  let model = modelContent;
  if (active && React.isValidElement<PartModelStageProps>(modelContent)) {
    const base = modelContent.props;
    model = React.cloneElement(modelContent, {
      onPlaneSelect: (plane: CadPlaneName) => {
        base.onPlaneSelect?.(plane);
        request(plane);
      },
    });
  }

  return { treeContent: tree, modelContent: model };
}
