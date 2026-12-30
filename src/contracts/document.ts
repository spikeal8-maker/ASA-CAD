import {validPin} from './assembly';
import {validateAssemblyJoints} from './assemblyJoints';
import {validateConstructions} from './construction';
import {validateExcluded} from './objects';
import { validateFaceEdit,validateFacePrism } from './facePrism';
import { validatePartDraft } from './partDraft';
import type {
  CadBodyId,
  CadConstraintId,
  CadDimensionId,
  CadDocumentId,
  CadFeatureId,
  CadMateId,
  CadOccurrenceId,
  CadSheetId,
  CadSketchEntityId,
  CadSketchId,
  CadStableReferenceId,
} from './ids';
import type {DrawingState} from './drawingRules';
import type { DraftLayer } from './draftLayers';
import { firstSheet, validateDraft, type DraftEntity, type SheetSettings } from './drafting';
import { createCadId } from './ids';
import { validateProjectionLinks } from './projectionLinks';
import { validateRoutes } from './patternSources';
import { validateCadPartSketchCollections } from './sketch';
import { validateObjects, type Item } from './objects';
import { validateFullFillet, validatePartFillet } from './partFillet';
import { validateCadPartSemantics } from './partSemantics';
import type { CadConstraint, CadDimension, CadSketch } from './sketch';

export type {
  CadCoincidentConstraint,
  CadConstraint,
  CadConstraintPointReference,
  CadDiameterDimension,
  CadDimension,
  CadFixedConstraint,
  CadHorizontalConstraint,
  CadHorizontalDimension,
  CadLinearDimension,
  CadAngularDimension,
  CadRadiusDimension,
  CadPartSketchCollections,
  CadPoint2,
  CadSketch,
  CadSketchCircleData,
  CadSketchCircleEntity,
  CadSketchArcData,
  CadSketchArcEntity,
  CadSketchEntity,
  CadSketchLineData,
  CadSketchLineEntity,
  CadSketchPointSelector,
  CadSketchSupport,
  CadVerticalConstraint,
  CadVerticalDimension,
} from './sketch';

export const CAD_DOCUMENT_SCHEMA_VERSION = 4 as const;
export const ASA_CAD_ENGINE_VERSION = '0.1.0-m1' as const;

export type CadDocumentKind =
  | 'part'
  | 'assembly'
  | 'drawing'
  | 'fragment'
  | 'specification'
  | 'text';

export type CadLengthUnit = 'mm' | 'cm' | 'm' | 'inch';

export interface CadDocumentReference {
  documentId: CadDocumentId;
  projectId?: string;
  revision?: number;
  versionId?: string;
  kind?: CadDocumentKind;
}

export interface CadBaseDocument {
  kind: CadDocumentKind;
  schemaVersion: typeof CAD_DOCUMENT_SCHEMA_VERSION;
  engineVersion: string;
  documentId: CadDocumentId;
  title: string;
  units: CadLengthUnit;
  metadata: Record<string, string | number | boolean | null>;
  linkedDocuments: CadDocumentReference[];
}

export interface CadOrigin {
  planes: readonly ['XY', 'XZ', 'YZ'];
}

export interface CadFeature {
  id: CadFeatureId;
  type: string;
  name: string;
  suppressed: boolean;
  parameters: Record<string, unknown>;
  inputReferences: CadStableReferenceId[];
}

export interface CadStableReference {
  id: CadStableReferenceId;
  ownerFeatureId?: CadFeatureId;
  semanticRole: string;
  locator: Record<string, unknown>;
}

export interface CadBody {
  id: CadBodyId;
  name: string;
  visible: boolean;
}

export interface CadPartDocument extends CadBaseDocument {
  kind: 'part';
  origin: CadOrigin;
  constructions?: import('./construction').Construction[];
  variables: Record<string, number>;
  sketches: CadSketch[];
  constraints: CadConstraint[];
  dimensions: CadDimension[];
  features: CadFeature[];
  bodies: CadBody[];
  stableReferences: CadStableReference[];
}

export interface CadTransform {
  translation: readonly [number, number, number];
  rotationQuaternion: readonly [number, number, number, number];
}

export interface CadAssemblyOccurrence {
  id: CadOccurrenceId;
  name: string;
  source: CadDocumentReference;
  /** Pinned ASA Lab snapshot. Legacy local references have no embedded part. */
  part?: CadPartDocument;
  transform: CadTransform;
  visible: boolean;
  suppressed: boolean;
  fixed: boolean;
}

export interface CadAssemblyMate {
  id: CadMateId;
  type: string;
  occurrenceIds: CadOccurrenceId[];
  references: CadStableReferenceId[];
  parameters: Record<string, unknown>;
  suppressed: boolean;
}

export interface CadAssemblyDocument extends CadBaseDocument {
  kind: 'assembly';
  variables: Record<string, number>;
  occurrences: CadAssemblyOccurrence[];
  mates: CadAssemblyMate[];
  stableReferences: CadStableReference[];
}

export interface CadDrawingSheet extends SheetSettings, DrawingState {
  patterns?: import('./profilePattern').ProfilePattern[];
  id: CadSheetId;
  layers?: DraftLayer[];
  name: string;
  entities: DraftEntity[];
}

export interface CadDrawingDocument extends CadBaseDocument {
  kind: 'drawing';
  sheets: CadDrawingSheet[];
  modelReferences: CadDocumentReference[];
}

export interface CadFragmentDocument extends CadBaseDocument, DrawingState {
  kind: 'fragment';
  entities: DraftEntity[];
  layers: DraftLayer[];
}

export interface CadSpecificationDocument extends CadBaseDocument {
  kind: 'specification';
  sourceReferences: CadDocumentReference[];
  sections: Array<Record<string, unknown>>;
}

export interface CadTextDocument extends CadBaseDocument {
  kind: 'text';
  pages: Array<Record<string, unknown>>;
}

export type CadDocument =
  | CadPartDocument
  | CadAssemblyDocument
  | CadDrawingDocument
  | CadFragmentDocument
  | CadSpecificationDocument
  | CadTextDocument;

export interface CreateCadDocumentOptions {
  title?: string;
  documentId?: CadDocumentId;
  units?: CadLengthUnit;
}

function createBaseDocument(kind: CadDocumentKind, options: CreateCadDocumentOptions = {}): CadBaseDocument {
  return {
    kind,
    schemaVersion: CAD_DOCUMENT_SCHEMA_VERSION,
    engineVersion: ASA_CAD_ENGINE_VERSION,
    documentId: options.documentId ?? createCadId<CadDocumentId>('doc'),
    title: options.title ?? defaultTitle(kind),
    units: options.units ?? 'mm',
    metadata: {},
    linkedDocuments: [],
  };
}

function defaultTitle(kind: CadDocumentKind): string {
  switch (kind) {
    case 'part': return 'Деталь';
    case 'assembly': return 'Сборка';
    case 'drawing': return 'Чертеж';
    case 'fragment': return 'Фрагмент';
    case 'specification': return 'Спецификация';
    case 'text': return 'Текстовый документ';
  }
}

export function createEmptyCadDocument(kind: 'part', options?: CreateCadDocumentOptions): CadPartDocument;
export function createEmptyCadDocument(kind: 'assembly', options?: CreateCadDocumentOptions): CadAssemblyDocument;
export function createEmptyCadDocument(kind: 'drawing', options?: CreateCadDocumentOptions): CadDrawingDocument;
export function createEmptyCadDocument(kind: 'fragment', options?: CreateCadDocumentOptions): CadFragmentDocument;
export function createEmptyCadDocument(kind: 'specification', options?: CreateCadDocumentOptions): CadSpecificationDocument;
export function createEmptyCadDocument(kind: 'text', options?: CreateCadDocumentOptions): CadTextDocument;
export function createEmptyCadDocument(kind: CadDocumentKind, options?: CreateCadDocumentOptions): CadDocument;
export function createEmptyCadDocument(
  kind: CadDocumentKind,
  options: CreateCadDocumentOptions = {},
): CadDocument {
  const base = createBaseDocument(kind, options);
  switch (kind) {
    case 'part':
      return {
        ...base,
        kind,
        origin: { planes: ['XY', 'XZ', 'YZ'] },
        variables: {},
        sketches: [],
        constraints: [],
        dimensions: [],
        features: [],
        bodies: [],
        stableReferences: [],
      };
    case 'assembly':
      return { ...base, kind, variables: {}, occurrences: [], mates: [], stableReferences: [] };
    case 'drawing':
      return { ...base, kind, sheets: [firstSheet(createCadId<CadSheetId>('sheet'), base.title)], modelReferences: [] };
    case 'fragment':
      return { ...base, kind, entities: [], layers: [] };
    case 'specification':
      return { ...base, kind, sourceReferences: [], sections: [] };
    case 'text':
      return { ...base, kind, pages: [] };
  }
}

export function serializeCadDocument(document: Readonly<CadDocument>): string {
  validateCadDocument(document);
  return JSON.stringify(document);
}

export function parseCadDocument(value: string | unknown): CadDocument {
  const parsed: unknown = typeof value === 'string' ? JSON.parse(value) : value;
  validateCadDocument(parsed);
  return parsed;
}

export function validateCadDocument(value: unknown): asserts value is CadDocument {
  if (!value || typeof value !== 'object') throw new Error('CadDocument must be an object');
  const document = value as Partial<CadDocument>;
  if (!['part', 'assembly', 'drawing', 'fragment', 'specification', 'text'].includes(String(document.kind))) {
    throw new Error(`Unsupported CadDocument kind: ${String(document.kind)}`);
  }
  if (document.schemaVersion !== CAD_DOCUMENT_SCHEMA_VERSION) {
    throw new Error(`Unsupported CadDocument schemaVersion: ${String(document.schemaVersion)}`);
  }
  if (typeof document.engineVersion !== 'string' || !document.engineVersion) {
    throw new Error('CadDocument.engineVersion is required');
  }
  if (typeof document.documentId !== 'string' || !document.documentId) {
    throw new Error('CadDocument.documentId is required');
  }
  if (typeof document.title !== 'string') throw new Error('CadDocument.title must be a string');
  if (!['mm', 'cm', 'm', 'inch'].includes(String(document.units))) {
    throw new Error(`Unsupported CadDocument units: ${String(document.units)}`);
  }
  if (document.kind === 'drawing' || document.kind === 'fragment') validateDraft(value as CadDrawingDocument | CadFragmentDocument);
  if (document.kind === 'assembly') {
    if (!Array.isArray(document.occurrences) || !Array.isArray(document.mates)) throw Error('Проверьте состав сборки');
    const ids = new Set<string>();
    for (const item of document.occurrences) {
      if (!item?.id || ids.has(item.id) || typeof item.name !== 'string' || !item.source?.documentId ||
          !Array.isArray(item.transform?.translation) || item.transform.translation.length !== 3 ||
          !item.transform.translation.every(Number.isFinite) || !Array.isArray(item.transform.rotationQuaternion) ||
          item.transform.rotationQuaternion.length !== 4 || !item.transform.rotationQuaternion.every(Number.isFinite))
        throw Error('Проверьте компонент и его положение');
      ids.add(item.id);
      if (item.part !== undefined) {
        if (item.part?.kind !== 'part' || item.part.documentId !== item.source.documentId ||
            item.source.kind !== 'part' || !validPin(item.source)) throw Error('Деталь не соответствует источнику сборки');
        validateCadDocument(item.part);
      }
    }
    validateAssemblyJoints(document as CadAssemblyDocument);
  }
  if (document.kind === 'part') {
    validateCadPartSketchCollections(value);
    validateCadPartSemantics(value as CadPartDocument);
    validateConstructions(value as CadPartDocument);
    validateProjectionLinks(value as CadPartDocument);
    const features=(value as CadPartDocument).features;
    features?.forEach((feature,index)=>{
      if (feature.type === 'full-fillet') validateFullFillet(value as CadPartDocument, feature.inputReferences);
      if (feature.type === 'fillet') validatePartFillet(value as CadPartDocument, feature.parameters.radius, feature.inputReferences);
      if (feature.type === 'face-prism') validateFacePrism(value as CadPartDocument, feature, index);
      if (feature.type === 'edit-faces') validateFaceEdit(value as CadPartDocument, feature, index);
      if (feature.type === 'draft') validatePartDraft(value as CadPartDocument, feature, index);
      if(feature.type==='objects'){
        if(index!==(value as CadPartDocument).features.findIndex(f=>f.type==='objects'))throw Error('В детали уже есть набор объектов');
        validateObjects(feature.parameters.objects as Item[]);
        if(feature.parameters.excluded!==undefined)
          validateExcluded(feature.parameters.objects as Item[],feature.parameters.excluded as Item[]);
        validateRoutes(value as CadPartDocument);
      }
    });
  }
}
