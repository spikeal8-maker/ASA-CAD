import React from 'react';
import type { CadShellMainProps } from '../CadShellMain';
import type { ParameterPanelProps } from '../ParameterPanelTypes';
import type { PartModelStageProps } from '../PartModelStage';
import type { DocumentTreeProps } from '../DocumentTree';
import type { SceneTool } from '../ViewportPresentation';
import { useExtrudePreview } from './ExtrudePreview';
import { FeatureEditorScope } from '../FeatureEditorScope';

export interface ModelScene {
  stage: PartModelStageProps;
  tree: DocumentTreeProps;
  panel: ParameterPanelProps;
  shell: CadShellMainProps;
  preview?: SceneTool;
}

export const ModelSceneContext = React.createContext<ModelScene | null>(null);

export function ProfileScene({shell,children}:React.PropsWithChildren<{shell:CadShellMainProps}>) {
  if (!React.isValidElement<PartModelStageProps>(shell.modelContent) ||
      !React.isValidElement<ParameterPanelProps>(shell.parametersContent) ||
      !React.isValidElement<DocumentTreeProps>(shell.treeContent)) return <>{children}</>;
  const stage = shell.modelContent.props, panel = shell.parametersContent.props, tree = shell.treeContent.props;
  if (stage.document?.kind !== 'part' || !panel.extrude || !tree.document) return <>{children}</>;
  return <PartScene {...{stage,panel,tree,shell}}>{children}</PartScene>;
}

function PartScene({stage,panel,tree,shell,children}: React.PropsWithChildren<ModelScene>) {
  const preview = useExtrudePreview(stage.document,stage.renderModel,shell.activeCommand ?? null,panel.extrude,panel.solvedProfile);
  const value = stage.activeWorkspace === 'sketch' && !preview ? null : {stage,tree,panel,shell,preview};
  return <ModelSceneContext.Provider value={value}>
    {stage.document?.kind === 'part'
      ? <FeatureEditorScope part={stage.document}>{children}</FeatureEditorScope> : children}
  </ModelSceneContext.Provider>;
}
