import { migrateCadDocument } from '../../contracts/migrations';
import { validateDraft, type DraftDocument } from '../../contracts/drafting';
import { readDxf } from '../kompas/drawing/dxf';

export async function openDraft(file:File):Promise<{doc:DraftDocument;note:string}> {
  if(file.size>5*1024*1024)throw Error('Размер файла превышает 5 МБ');
  const data=await file.text();
  if(/\.dxf$/i.test(file.name)) {
    const {doc,skipped}=readDxf(data,file.name.slice(0,-4));
    return {doc,note:'Геометрия откроется во фрагменте на одном слое. Объектов '+doc.entities.length+
        (skipped.length?' · Пропущены '+skipped.join(', '):'')};
  }
  const doc=migrateCadDocument(data);
  if(doc.kind!=='drawing' && doc.kind!=='fragment')throw Error('Выберите чертёж или фрагмент ASA-CAD');
  validateDraft(doc);
  return {doc,note:doc.kind==='drawing'?'Чертёж · листов '+doc.sheets.length:'Фрагмент · объектов '+doc.entities.length};
}
