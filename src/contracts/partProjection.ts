import type { CadDocumentReference, CadLengthUnit } from './document';
import type { CadDraftId, CadSheetId } from './ids';
import type { Point } from './drafting';
import type { CadRenderModel } from './render';

export type ViewLayout = 'standard'|'front'|'top'|'left'|'iso';
export interface ModelSource extends CadDocumentReference {
  kind:'part';
  projectId:string;
  revision:number;
  title:string;
  host:'lab'|'local';
  units:CadLengthUnit;
}
export type ViewBox = {center:Point;size:Point};
export interface Projection extends ModelSource {
  binding:'asa-screen-views-v1';
  sheetId:CadSheetId;
  layout:ViewLayout;
  ids:CadDraftId[];
  signature:string;
  frames:ViewBox[];
}
// The mesh is an input to one command. Only the associative drawing and its
// checked source identity are retained in the document and its undo history.
export interface ProjectionEdit {
  op:'modelViews';
  owner:string;
  sheetId:CadSheetId;
  source:ModelSource;
  layout:ViewLayout;
  model:CadRenderModel;
}
