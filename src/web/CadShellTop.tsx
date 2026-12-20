import React from 'react';
import { PartSheetAction } from './launcher/usePartSheet';
import type { CadDocumentKind } from '../contracts/document';
import type { CadUiAction } from './CadUiAction';
import type { Workspace } from './CadWorkspaceTypes';
import { KompasTop } from './kompas/KompasTop';
import { CadShellTop as FusionTop } from './fusion/LiveTop';
import { useEditorMode } from './EditorMode';
import { LabMode } from './launcher/LabProject';

export type CadWorkspaceId = Workspace;

export interface CadShellTopProps {
  documentKind: CadDocumentKind; documentTitle: string; dirty: boolean;
  activeWorkspace: CadWorkspaceId; setActiveWorkspace: (workspace: CadWorkspaceId) => void;
  search: string; setSearch: (value: string) => void; searchableActions: CadUiAction[];
  getAction: (id: string) => CadUiAction;
  showRoadmapCommands: boolean;
  rectangleReady: boolean; rectangleWidth: number; rectangleHeight: number;
  circleReady: boolean; circleDiameter: number; viewName: string;
}

/** One product shell on every viewport; its layout adapts without swapping CAD UI implementations. */
export function CadShellTop(props: CadShellTopProps) {
  const mode = useEditorMode();
  const documentTitle = React.useContext(LabMode)?.title ?? props.documentTitle;
  return <PartSheetAction.Provider value={props.getAction('part.createDrawing')}>
    {mode === 'fusion' ? <FusionTop {...props} documentTitle={documentTitle} /> : <KompasTop {...props} documentTitle={documentTitle} />}
  </PartSheetAction.Provider>;
}
