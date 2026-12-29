import type {
  CadBodyId, CadDraftId, CadSheetId, CadOccurrenceId, CadMateId,
  CadConstraintId,
  CadDimensionId,
  CadFeatureId,
  CadSketchEntityId,
  CadSketchId,
  CadStableReferenceId,
} from './ids';

import type { DraftLayer } from './draftLayers';
import type { DraftGeometry, SheetSettings } from './drafting';
import type { CadDocumentReference, CadPartDocument } from './document';

export interface SpecRow { code: string; name: string; quantity: number; note: string }
export interface ComponentPlacement { name: string; source: CadDocumentReference; translation: readonly [number, number, number]; part?: CadPartDocument }
export type ComponentEdit = import('./assemblyJoints').JointEdit
  | { op:'add'; placement:ComponentPlacement }
  | { op:'pinLocal'; id:CadOccurrenceId; projectId:string; revision:number; part:CadPartDocument }
  | { op:'remove'|'resetRotation'; id:CadOccurrenceId }
  | { op:'move'|'duplicate'; id:CadOccurrenceId; translation:ComponentPlacement['translation'] }
  | { op:'rotate'; id:CadOccurrenceId; axis:'X'|'Y'|'Z'; degrees:number }
  | { op:'visibility'; id:CadOccurrenceId; visible:boolean }
  | { op:'refresh'; ids:CadOccurrenceId[]; projectId:string; from:number; revision:number; part:CadPartDocument };

export type CadSketchPointName = 'a' | 'b' | 'c';
export type CadSketchOffsetSide = 'left' | 'right' | 'inside' | 'outside';
export type CadRevolveAxis = 'horizontal' | 'vertical' | { entityId: CadSketchEntityId };

export interface CadSketchCommandReference {
  entityId: CadSketchEntityId;
  point?: CadSketchPointName;
}

export type CadCommandId =
  | 'draft.batch'
  | 'draft.layers'
  | 'draft.create'
  | 'draft.update'
  | 'draft.delete'
  | 'drawing.sheet'
  | 'text.edit'
  | 'spec.rows'
  | 'assembly.component'
  | 'document.rebuild'
  | 'sketch.create'
  | 'sketch.line'
  | 'sketch.rectangle'
  | 'sketch.circle'
  | 'sketch.arc'
  | 'sketch.shape'
  | 'sketch.change'
  | 'sketch.offset'
  | 'sketch.entity.delete'
  | 'sketch.entity.translate'
  | 'sketch.trim'
  | 'sketch.extend'
  | 'sketch.fillet'
  | 'sketch.construction'
  | 'sketch.finish'
  | 'constraint.coincident'
  | 'constraint.horizontal'
  | 'constraint.vertical'
  | 'constraint.parallel'
  | 'constraint.perpendicular'
  | 'constraint.tangent'
  | 'constraint.concentric'
  | 'constraint.equal'
  | 'constraint.symmetric'
  | 'constraint.pointOnCurve'
  | 'constraint.fixed'
  | 'dimension.linear'
  | 'dimension.horizontal'
  | 'dimension.vertical'
  | 'dimension.diameter'
  | 'dimension.radius'
  | 'dimension.angular'
  | 'feature.objects'
  | 'feature.editParameter'
  | 'feature.construction'
  | 'feature.material'
  | 'feature.remove'
  | 'feature.configure'
  | 'part.color'
  | 'feature.primitive'
  | 'feature.box'
  | 'feature.extrude'
  | 'feature.cutExtrude'
  | 'feature.revolve'
  | 'feature.cutRevolve'
  | 'feature.fillet'
  | 'feature.fullFillet'
  | 'feature.chamfer'
  | 'feature.facePrism'
  | 'feature.editFaces'
  | 'feature.draft'
  | 'feature.shell'
  | 'feature.offsetFace'
  | 'part.dimension.setValue';

export type CadPlaneName = 'XY' | 'XZ' | 'YZ';

export interface CadCommandMap {
  'sketch.shape': import('./sketchShapes').ShapeInput;
  'sketch.change': import('./sketchChanges').ChangeInput;
  'draft.batch': {sheetId?:CadSheetId; add:DraftGeometry[]; remove:CadDraftId[]; copySources?:CadDraftId[]; param?:import('./drawingRules').ParamAction; linkProfile?:boolean; profile?:import('./profilePattern').PatternAction};
  'draft.layers': { sheetId?: CadSheetId; layers:DraftLayer[] };
  'draft.create': { sheetId?: CadSheetId; geometry: DraftGeometry };
  'draft.update': { sheetId?: CadSheetId; entityId: CadDraftId; geometry: DraftGeometry };
  'draft.delete': { sheetId?: CadSheetId; entityId: CadDraftId };
  'drawing.sheet': { op: 'add' } | { op: 'remove'; sheetId: CadSheetId }
    | import('./partProjection').ProjectionEdit
    | { op: 'edit'; sheetId: CadSheetId; settings: SheetSettings };
  'text.edit': { text: string };
  'spec.rows': { rows: SpecRow[] };
  'assembly.component': ComponentEdit;
  'document.rebuild': Record<string, never>;
  'sketch.create': {
    support: CadPlaneName | CadStableReferenceId;
    name?: string;
  };
  'sketch.line': {
    sketchId: CadSketchId;
    from: readonly [number, number];
    to: readonly [number, number];
    /** Relations created atomically with the line in one Undo frame. */
    coincidentFrom?: CadSketchCommandReference;
    coincidentTo?: CadSketchCommandReference;
    orientation?: 'horizontal' | 'vertical';
    lengthDimension?: number;
  };
  'sketch.rectangle': {
    sketchId: CadSketchId;
    origin: readonly [number, number];
    width: number;
    height: number;
  };
  'sketch.circle': {
    sketchId: CadSketchId;
    center: readonly [number, number];
    diameter: number;
  };
  'sketch.arc': {
    sketchId: CadSketchId;
    center: readonly [number, number];
    start: readonly [number, number];
    end: readonly [number, number];
  };
  'sketch.offset': {
    sketchId: CadSketchId;
    entityId: CadSketchEntityId;
    /** Positive offset distance in document units (mm). */
    distance: number;
    /** Lines use left/right; circles and arcs use inside/outside. */
    side?: CadSketchOffsetSide;
  };
  'sketch.entity.delete': {
    sketchId: CadSketchId;
    entityId: CadSketchEntityId;
  };
  'sketch.entity.translate': {
    sketchId: CadSketchId;
    entityId: CadSketchEntityId;
    delta: readonly [number, number];
  };
  'sketch.trim': { sketchId: CadSketchId; entityId: CadSketchEntityId; point: readonly [number, number] };
  'sketch.extend': { sketchId: CadSketchId; entityId: CadSketchEntityId; point: readonly [number, number] };
  'sketch.fillet': {
    sketchId: CadSketchId;
    entityIds: readonly [CadSketchEntityId, CadSketchEntityId];
    /** Positive finite fillet radius in document units (mm). */
    radius: number;
  };
  'sketch.construction': { sketchId: CadSketchId; entityId: CadSketchEntityId };
  'sketch.finish': {
    sketchId: CadSketchId;
  };
  'constraint.coincident': {
    sketchId: CadSketchId;
    a: CadSketchCommandReference;
    b: CadSketchCommandReference;
  };
  'constraint.horizontal': {
    sketchId: CadSketchId;
    entityId: CadSketchEntityId;
  };
  'constraint.vertical': {
    sketchId: CadSketchId;
    entityId: CadSketchEntityId;
  };
  'constraint.parallel': {
    sketchId: CadSketchId;
    aEntityId: CadSketchEntityId;
    bEntityId: CadSketchEntityId;
  };
  'constraint.perpendicular': {
    sketchId: CadSketchId;
    aEntityId: CadSketchEntityId;
    bEntityId: CadSketchEntityId;
  };
  'constraint.tangent': {
    sketchId: CadSketchId;
    aEntityId: CadSketchEntityId;
    bEntityId: CadSketchEntityId;
  };
  'constraint.concentric': {
    sketchId: CadSketchId;
    aEntityId: CadSketchEntityId;
    bEntityId: CadSketchEntityId;
  };
  'constraint.equal': {
    sketchId: CadSketchId;
    aEntityId: CadSketchEntityId;
    bEntityId: CadSketchEntityId;
  };
  'constraint.symmetric': {
    sketchId: CadSketchId;
    a: CadSketchCommandReference;
    b: CadSketchCommandReference;
    axisEntityId: CadSketchEntityId;
  };
  'constraint.pointOnCurve': {
    sketchId: CadSketchId;
    source: CadSketchCommandReference;
    targetEntityId: CadSketchEntityId;
  };
  'constraint.fixed': {
    sketchId: CadSketchId;
    entityId: CadSketchEntityId;
    /** Serializable solver result that becomes persisted authority atomically with Fixed. M3.7B starts Line-only. */
    frozenGeometry: {
      type: 'line';
      from: readonly [number, number];
      to: readonly [number, number];
    };
  };
  'dimension.linear': {
    sketchId: CadSketchId;
    entityIds: CadSketchEntityId[];
    value: number;
    name?: string;
  };
  'dimension.horizontal': {
    sketchId: CadSketchId;
    entityId: CadSketchEntityId;
    value: number;
    name?: string;
  };
  'dimension.vertical': {
    sketchId: CadSketchId;
    entityId: CadSketchEntityId;
    value: number;
    name?: string;
  };
  'dimension.diameter': {
    sketchId: CadSketchId;
    entityId: CadSketchEntityId;
    value: number;
    name?: string;
  };
  'dimension.radius': {
    sketchId: CadSketchId;
    entityId: CadSketchEntityId;
    value: number;
    name?: string;
  };
  'dimension.angular': {
    sketchId: CadSketchId;
    aEntityId: CadSketchEntityId;
    bEntityId: CadSketchEntityId;
    value: number;
    name?: string;
  };
  'feature.objects': { objects: import('./objects').Item[];excluded?:import('./objects').Item[];pathEdits?:import('./patternRoute').PathEdit[] };
  'feature.editParameter': {featureId:CadFeatureId; values:Record<string,number>};
  'feature.construction': import('./construction').ConstructionChange;
  'feature.material': {material:import('./partMaterial').PartMaterial|null;library?:import('./partMaterial').PartMaterial[]};
  'feature.remove': {ids:CadFeatureId[]};
  'feature.configure': import('./configurations').Configure;
  'part.color': { color: string };
  'feature.primitive': import('./primitive').Primitive & { color?: string };
  'feature.box': { sizeX: number; sizeY: number; sizeZ: number; additive?: boolean };
  'feature.extrude': {
    profileValues?: Record<string,number>;
    /** Existing operation with the same sketch. Never serialized as a parameter. */
    editId?: CadFeatureId;
    sketchId: CadSketchId;
    /** Adding material in the editor must increase volume. Legacy files omit this flag. */
    requireGrowth?: boolean;
    distance: number;
    symmetric?: boolean;
    reverse?: boolean;
  };
  'feature.cutExtrude': {
    profileValues?: Record<string,number>;
    /** Existing operation with the same sketch. Never serialized as a parameter. */
    editId?: CadFeatureId;
    sketchId: CadSketchId;
    end: 'blind' | 'through-all';
    /** Optional world-axis side for a blind cut measured from the local stock surface. */
    entrySide?: 'min' | 'max';
    /** Opt-in UI bounded anchors; absent keeps the legacy saved-document prism. */
    anchor?: 'profile' | 'support';
    /** Optional coaxial counterbore/countersink entry on one circular sketch profile. */
    hole?: import('./holeModifier').CadHoleModifier;
    bottom?: import('./boreBottom').BoreBottom;
    coneAngle?: number;
    entryPosition?: number;
    distance?: number;
  };
  'feature.revolve': {
    sketchId: CadSketchId;
    angle: number;
    axis: CadRevolveAxis;
    reverse?: boolean;
  };
  'feature.cutRevolve': {
    sketchId: CadSketchId;
    angle: number;
    axis: CadRevolveAxis;
    reverse?: boolean;
  };
  'feature.fullFillet': {
    /** Two parallel side faces and their shared end face, in any order. */
    references: CadStableReferenceId[];
  };
  'feature.fillet': {
    references: CadStableReferenceId[];
    radius: number;
  };
  'feature.chamfer': {
    references: CadStableReferenceId[];
    distance: number;
  };
  'feature.facePrism': { offset: number; references: CadStableReferenceId[] };
  'feature.editFaces': {references:CadStableReferenceId[]}&(
    {operation:'remove'|'replace'}|{operation:'split'|'silhouette';axis:0|1|2;offset:number}
  );
  'feature.draft': { angle: number; plane: CadPlaneName | 'face'|'edge'; references: CadStableReferenceId[] };
  'feature.shell': {
    thickness: number;
    references?: CadStableReferenceId[];
  };
  'feature.offsetFace': { target: string; axis: 0|1|2; side: -1|1; offset: number };
  'part.dimension.setValue': {
    dimensionId: CadDimensionId;
    value: number;
  };
}

export type CadCommand<K extends CadCommandId = CadCommandId> = K extends CadCommandId
  ? { id: K; payload: CadCommandMap[K] }
  : never;

export interface CadCommandResult {
  ok: boolean;
  changed: boolean;
  createdIds?: Array<
    | CadDraftId | CadSheetId | CadOccurrenceId | CadMateId
    | CadSketchId
    | CadSketchEntityId
    | CadConstraintId
    | CadDimensionId
    | CadFeatureId
    | CadBodyId
    | CadStableReferenceId
  >;
  warnings?: string[];
  error?: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
}

export interface CadCommandAvailability {
  enabled: boolean;
  reason?: string;
}
