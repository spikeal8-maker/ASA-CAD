import type { CadDrawingDocument } from './document';
import { createCadId, type CadDraftId } from './ids';
import { linkDimension, type DraftGeometry, type Point } from './drafting';

export type DrawingTemplate = 'a4' | 'a4-portrait' | 'a3' | 'plate';

/** A new set of editable objects for each exercise, with references scoped to this copy. */
export function applyDrawingTemplate(doc: CadDrawingDocument, template:DrawingTemplate) {
  const sheet = doc.sheets[0];
  if (doc.title==='Новый чертеж' && template!=='plate') sheet.stamp.name='';
  if (template==='a4-portrait') sheet.orientation='portrait';
  if (template==='a3') sheet.format='A3';
  if (template!=='plate') return;
  sheet.stamp.designation='АСА.01.001';
  sheet.stamp.material='Сталь 20';
  const insert=(geometry:DraftGeometry)=>{
    const id=createCadId<CadDraftId>('draft');
    sheet.entities.push({...linkDimension(geometry,sheet.entities),id});
    return id;
  };
  const measure=(...points: Point[])=>insert({type:'linear',style:'thin',points});
  const bore=(x:number,y:number,r:number)=>insert({type:'circle',style:'main',centerMark:true,points:[[x,y],[x+r,y]]});
  insert({type:'rectangle',style:'main',points:[[65,85],[225,165]]});
  measure([65,165],[225,165],[140,185]);
  measure([65,85],[65,165],[45,130]);
  bore(85,105,5); bore(85,145,5); bore(205,105,5);
  const corner=bore(205,145,5), middle=bore(145,125,20);
  insert({type:'diameter',style:'thin',source:middle,points:[[175,155]]});
  insert({type:'diameter',style:'thin',source:corner,points:[[240,175]]});
  measure([85,105],[205,105],[140,70]);
  measure([205,105],[205,145],[240,135]);
  insert({type:'text',style:'thin',text:'4 отв.',points:[[252,175]]});
}
