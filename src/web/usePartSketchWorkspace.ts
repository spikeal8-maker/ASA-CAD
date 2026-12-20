import {useState} from 'react';
import type {CadApplication} from '../contracts/application';
import type {CadDocument} from '../contracts/document';
import {useSketchSession} from './useSketchSession';
import {useFullFillet} from './useFullFillet';
import {usePartSelectionController} from './usePartSelectionController';
import {useSketchEditingController} from './useSketchEditingController';
import {useSketchDimensionController} from './useSketchDimensionController';
import {useSketchDimensionCreation} from './useSketchDimensionCreationControllers';
import {useSketchConstraintControllers} from './useSketchConstraintControllers';
import {useSketchEntityMutationController} from './useSketchEntityMutationController';
import {usePartFeatureController} from './usePartFeatureController';
import {partDocument} from './PartSketchWorkspaceModel';
import type {CadWorkspacePanel, Workspace} from './PartSketchWorkspaceTypes';
import {usePartWorkspaceNavigation} from './usePartWorkspaceNavigation';
import {useEditorMode} from './EditorMode';
import {cancelCmd,dispatchCmd,gateAll,sketchGate} from './SketchWorkspaceMutationBindings';
export interface PartSketchWorkspaceOptions {
  app: CadApplication; document: Readonly<CadDocument>; renderModelAvailable: boolean;
  setPanel(panel: CadWorkspacePanel): void; setNotice(message: string): void;
}
export function usePartSketchWorkspace(options: PartSketchWorkspaceOptions) {
  const { app,document,renderModelAvailable,setPanel,setNotice }=options;
  const [activeWorkspace,setActiveWorkspace]=useState<Workspace>('solid');
  const [activeCommand,setActiveCommand]=useState<string | null>(null);
  const part=partDocument(document);
  const {
    activeSketchId,activeSketch:sketch,selectedEntityId,
    enterSketch:activateSketch,clearActiveSketch,selectEntity,clearEntitySelection,
  }=useSketchSession(part);
  const selection=usePartSelectionController({
    part,activeSketchId,clearSketchEntitySelection: clearEntitySelection,
    selectSketchEntity: selectEntity,setNotice,
  });
  const editing=useSketchEditingController({
    app,activeSketchId,sketch,activeCommand,setActiveCommand,setActiveWorkspace,
    setPanel,setNotice,clearTransientSelection: selection.clearTransientSelection,
    finishSession: clearActiveSketch,
  });
  const entityMutations=useSketchEntityMutationController({
    app,activeSketchId,selectedEntityId,setNotice,clearEntitySelection,
  });
  const constraints=useSketchConstraintControllers({
    app,activeSketchId,sketch,selectedEntityId,setActiveCommand,setPanel,setNotice,
  });
  const dimensions=useSketchDimensionController({
    app,setActiveCommand,setActiveWorkspace,setPanel,setNotice,activeSketchId,
    clearTransientSelection: selection.clearTransientSelection,
    setRectangleWidth: editing.setRectangleWidth,
    setRectangleHeight: editing.setRectangleHeight,
    setCircleDiameter: editing.setCircleDiameter,
  });
  const creation=useSketchDimensionCreation({
    app,activeCommand,activeSketchId,sketch,selectedEntityId,
    setActiveCommand,setPanel,setNotice,
  });
  const featureSketch=sketch??part?.sketches.at(-1)??null;
  const input={...selection,app,document,renderModelAvailable,activeSketchId,activeCommand,sketch:featureSketch,
    setActiveCommand,setActiveWorkspace,setPanel,setNotice,activateSketch};
  const features=usePartFeatureController(input);
  const fullFillet=useFullFillet(input,selection,features.beginFillet);
  const navigation=usePartWorkspaceNavigation({
    app,setActiveCommand,setActiveWorkspace,setPanel,setNotice,
    activateSketch,clearActiveSketch,clearTransientSelection: selection.clearTransientSelection,
    clearDimensionEdit: dimensions.clearDimensionEdit,
  });
  // Only a solid tree edit can run without a sketch camera in Fusion.
  const gate=sketchGate({fusionActive:useEditorMode()==='fusion',documentId:document.documentId,sketchId:activeSketchId,
    workspace:activeWorkspace,reject:setNotice});
  function cancelCommand(){
    cancelCmd({activeCommand,dimensionCreationMode:creation.dimensionCreation.mode,
      cancelDimensionCreation:creation.dimensionCreation.cancel,resetActiveTool:editing.resetActiveTool,
      resetExtrude:features.extrude.reset,clearDimensionEdit:dimensions.clearDimensionEdit,
      clearTransientSelection:selection.clearTransientSelection,setActiveCommand,setPanel,setActiveWorkspace,
      notice:setNotice,documentKind:document.kind});
  }
  const commitActiveCommand=()=>fullFillet.active?fullFillet.commit():activeCommand==='part.offsetFace'?features.pressPull.commit():dispatchCmd(gate,{
    ...editing,activeCommand,commitCreateSketch:features.commitCreateSketch,
    commitExtrude:features.extrude.commit,commitCut:features.commitCut,commitFillet:features.commitFillet,
    dimensionCreationMode:creation.dimensionCreation.mode,commitDimensionCreation:creation.dimensionCreation.commit,
    commitDimensionEdit:dimensions.commitDimensionEdit});
  return {
    ...editing,...features,
    activeWorkspace,setActiveWorkspace,activeCommand,activeSketchId,
    selectedSketchEntityId: selectedEntityId,
    ...constraints,
    ...creation,
    ...selection, fullFillet,
    dimensionEditValue: dimensions.dimensionEditValue,setDimensionEditValue: dimensions.setDimensionEditValue,
    sketch,
    clearSketchEntitySelection: clearEntitySelection,...navigation,
    handleViewportPick: fullFillet.active ? fullFillet.pick : selection.handleViewportPick,
    clearSelectedPick: fullFillet.active ? fullFillet.undo : selection.clearSelectedPick,
    deleteSelectedSketchEntity: entityMutations.deleteSelectedSketchEntity,
    toggleSelectedConstruction: entityMutations.toggleSelectedConstruction,
    translateSketchEntity: entityMutations.translateSketchEntity,
    beginDimensionEdit: dimensions.beginDimensionEdit,commitDimensionEdit: dimensions.commitDimensionEdit,
    ...gateAll(gate,editing,constraints,entityMutations,dimensions,creation),
    cancelCommand,commitActiveCommand,
  };
}
