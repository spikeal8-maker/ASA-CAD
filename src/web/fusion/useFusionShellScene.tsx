import { SurfaceActions } from '../SurfaceActions';
import { useDraftScene } from '../solidDraft/DraftAngle';
import React, { useSyncExternalStore } from 'react';
import type { CadPartDocument } from '../../contracts/document';
import type { CadShellMainProps } from '../CadShellMain';
import type { PartModelStageProps } from '../PartModelStage';
import { FusionShellPanel } from './FusionShellPanel';
import { addFusionShellPick, getFusionShellStateFor, subscribeFusionShell } from './FusionShell';

/** Shell face picking/cloning and the Shell panel slot kept out of the large LiveMain owner. */
export function useShellScene(
  part: CadPartDocument | null,
  p: CadShellMainProps,
  sketchMode: boolean,
) {
  const modelProps = React.isValidElement<PartModelStageProps>(p.modelContent) ? p.modelContent.props : null;
  const shellState = useSyncExternalStore(
    subscribeFusionShell,
    () => getFusionShellStateFor(part),
    () => getFusionShellStateFor(part),
  );
  const shellMode = shellState.open && !!part && !sketchMode && !p.activeCommand;
  let modelContent = p.modelContent;
  if (shellMode && modelProps && React.isValidElement<PartModelStageProps>(p.modelContent)) {
    const basePick = modelProps.onPick;
    modelContent = React.cloneElement(p.modelContent as React.ReactElement<PartModelStageProps>, {
      selectionMode: 'face',
      onPick: (pick) => {
        if (pick.kind === 'face' && pick.sourceFeatureId && part) {
          addFusionShellPick(part, {
            sourceFeatureId: pick.sourceFeatureId,
            point: pick.point,
            meshId: pick.meshId,
            faceIndex: pick.faceIndex,
          });
        }
        basePick?.(pick);
      },
    });
  }
  const shellPanel = (
    <FusionShellPanel document={part} activeCommand={p.activeCommand || null} workspace={sketchMode ? 'sketch' : 'solid'} />
  );
  const draft = useDraftScene(part, modelContent, sketchMode || !!p.activeCommand || shellMode);
  const kind = modelProps?.selectedBodyId && modelProps.selectedPick?.kind;
  const shortcuts = modelProps && kind && !p.activeCommand && !sketchMode && !shellMode && !draft.panel
    && <SurfaceActions stage={modelProps} getAction={p.getAction}/>;
  return { modelContent: draft.modelContent, shellPanel: <>{shortcuts}{shellPanel}{draft.panel}</> };
}
