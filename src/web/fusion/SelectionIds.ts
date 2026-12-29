export const tools={
  selectWindow:'window',selectFreeForm:'free',selectPaint:'paint',
  SelectByNameCommand:'name',SelectByBoundaryCommand:'boundary',FusionSelectBodiesBySizeCommand:'size',
  SelectByInvertCommand:'invert',FusionSelectSeedAndBoundaryFacesCommand:'region',
  SelectBodyPriorityCommand:'body',SelectFacePriorityCommand:'face',SelectEdgePriorityCommand:'edge',
  SelectionFilterCommand:'filters',
} as const;
export type Tool=keyof typeof tools;
export const isSelectionTool=(id:string):id is Tool=>Object.hasOwn(tools,id);

export const meshEdits={
  ParaMeshPlanarSectionCommand:'section',
  ParaMeshReverseNormalsCommand:'reverseNormals',
  ParaMeshPlaneCutCommand:'meshCut',ParaMeshHollowCommand:'hollow',ParaMeshExtractCommand:'separate',
  ParaMeshRemeshCommand:'remesh',ParaMeshReduceCommand:'reduce',ParaMeshBaseFeatureCreateCommand:'vertex',
  ParaMeshCalculateFaceGroupsCommand:'groupFaces',ParaMeshMergeFaceGroupsCommand:'mergeGroups',
  ParaMeshEmptyBaseFeatureCommand:'base',ParaMeshRepairCommand:'repair',
} as const;
export const edits={
  FusionImportCommandFromToolbar:'component',FusionDuplicateWithJointsCommand:'duplicateJoints',
  PushDeriveCommand:'deriveOut',PullDeriveCommand:'deriveIn',NewAssemblyFromPartCommand:'assembly',
  BaseFeatureCreationCommand:'direct',
  FusionStartDesignConfigModeCmd:'newConfig',FusionShowDesignConfigPanelCmd:'configs',FusionConfigurationRulesCmd:'rules',
  ...meshEdits,FacegroupsToggleCmd:'showGroups',
  MaterialCommand:'library',FusionSplitBodyCommand:'split',FusionRemoveFeaturesCommand:'removeFeatures',
  FusionCombineCommand:'combine',FusionDeleteCommand:'delete',SoftDeleteCommand:'exclude',
  AppearanceCommand:'color',PhysicalMaterialCommand:'material',FusionViewColorCyclingToggleCmd:'colors',
  ParaMeshInsertAlignCommand:'insert',ParaMeshScaleCommand:'meshScale',ParaMeshTessellateCommand:'tessellate',
  ParaMeshCombineCommand:'meshCombine',ParaMeshRemoveCommand:'meshExclude',ParaMeshSmoothCommand:'smooth',
  ParaMeshConvertCommand:'convert',ReplaceWithPrimitivesCommand:'replace',PatternOnPath:'path',
} as const;
export type EditId=keyof typeof edits;
export type EditMode=typeof edits[EditId];
export const isSelectionEdit=(id:string):id is EditId=>Object.hasOwn(edits,id);
