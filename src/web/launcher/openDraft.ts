import { migrateCadDocument } from '../../contracts/migrations';
import { validateDraft, type DraftDocument } from '../../contracts/drafting';
import { readDxf } from '../kompas/drawing/dxf';
import {decodeDxf} from '../kompas/drawing/DxfBlocks';

export type ImportedProject=DraftDocument|import('../../contracts/document').CadPartDocument;
export async function openDraft(file:File):Promise<{doc:ImportedProject;note:string}> {
  if(file.size>5*1024*1024)throw Error('Размер файла превышает 5 МБ');
  const dxf=/\.dxf$/i.test(file.name);
  const data=await (dxf?decodeDxf(file):file.text());
  if(dxf) {
    const {doc,skipped}=readDxf(data,file.name.slice(0,-4));
    return {doc,note:'Откроется фрагмент. Слоёв '+(doc.layers.length+1)+'. Объектов '+doc.entities.length+
        (skipped.length?' · Пропущены '+skipped.join(', '):'')};
  }
  const doc=migrateCadDocument(data);
  if(doc.kind==='part')return {doc,note:'Деталь · эскизов '+doc.sketches.length+' · операций '+doc.features.length};
  if(doc.kind!=='drawing' && doc.kind!=='fragment')throw Error('Выберите деталь, чертёж или фрагмент ASA-CAD');
  validateDraft(doc);
  return {doc,note:doc.kind==='drawing'?'Чертёж · листов '+doc.sheets.length:'Фрагмент · объектов '+doc.entities.length};
}
