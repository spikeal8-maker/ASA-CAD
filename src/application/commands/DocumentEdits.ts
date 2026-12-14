import type { CadCommand, CadCommandId, CadCommandResult } from '../../contracts/commands';
import type { CadDocument, CadDocumentKind } from '../../contracts/document';
import { canonicalGeometry, resolveAnchor, draftEntities, firstSheet, validateDraft } from '../../contracts/drafting';
import { createCadId, type CadDraftId, type CadOccurrenceId, type CadSheetId } from '../../contracts/ids';

const kinds: Record<string, CadDocumentKind[]> = {
  'draft.batch':['drawing','fragment'], 'draft.layers':['drawing','fragment'],
  'draft.create': ['drawing','fragment'], 'draft.update': ['drawing','fragment'], 'draft.delete': ['drawing','fragment'],
  'drawing.sheet': ['drawing'], 'text.edit': ['text'], 'spec.rows': ['specification'], 'assembly.component': ['assembly'],
};
type EditId = Extract<CadCommandId, `draft.${string}` | 'drawing.sheet' | 'text.edit' | 'spec.rows' | 'assembly.component'>;
export function isEditId(id: CadCommandId): id is EditId { return Object.hasOwn(kinds,id); }
export function isEdit(cmd: CadCommand): cmd is CadCommand<EditId> { return isEditId(cmd.id); }
export function editAvailability(kind: CadDocumentKind, id: EditId) {
  return kinds[id].includes(kind) ? { enabled: true } : { enabled:false, reason: 'Команда другого типа документа' };
}

export function applyDocumentEdit(doc: CadDocument, cmd: CadCommand<EditId>): CadCommandResult {
  const result: CadCommandResult = { ok:true, changed:true };
  if (doc.kind === 'drawing' && cmd.id === 'drawing.sheet') {
    const p = cmd.payload;
    if (p.op === 'add') {
      const id = createCadId<CadSheetId>('sheet');
      const s = firstSheet(id,doc.title);
      s.orientation=doc.sheets[0].orientation; s.format=doc.sheets[0].format;
      s.stamp={...structuredClone(doc.sheets[0].stamp),form:'2a'};
      let i = doc.sheets.length+1;
      while (doc.sheets.some(item => item.name === 'Лист '+i)) i++;
      doc.sheets.push({ ...s, name:'Лист '+i });
      result.createdIds = [id];
    } else {
      const sheet = doc.sheets.find(s => s.id === p.sheetId);
      if (!sheet) throw Error('Нет такого листа');
      if (p.op === 'remove') {
        if (doc.sheets.length === 1) throw Error('Единственный лист удалить нельзя');
        doc.sheets.splice(doc.sheets.indexOf(sheet),1);
      } else {
        const { format, orientation, scale, stamp } = p.settings;
        Object.assign(sheet, { format, orientation, scale, stamp:structuredClone(stamp) });
      }
    }
    validateDraft(doc);
  } else if ((doc.kind==='drawing'||doc.kind==='fragment')&&cmd.id==='draft.batch') {
    const {sheetId,add,remove}=cmd.payload;
    const list=draftEntities(doc,sheetId);
    if((!add.length&&!remove.length)||add.length>500||remove.length>500||remove.some(id=>!list.some(e=>e.id===id)))
      throw Error('Некорректный набор объектов');
    if(list.some(e=>e.source&&remove.includes(e.source)||e.links?.some(ref=>ref&&remove.includes(ref.id))))
      throw Error('Разбиение изменит привязки. Сначала снимите связанные размеры.');
    for(let i=list.length-1;i>=0;i--)if(remove.includes(list[i].id))list.splice(i,1);
    const ids=add.map(()=>createCadId<CadDraftId>('draft'));
    const sources=cmd.payload.copySources;
    if(sources&&(!sources.length||remove.length||!add.length||add.length%sources.length||
      new Set(sources).size!==sources.length||sources.some(id=>!list.some(e=>e.id===id))))
      throw Error('Некорректная группа массива');
    const copies=add.map((geometry,i)=>{
      const copy=canonicalGeometry(structuredClone(geometry));
      if(sources){
        // Each source owns a consecutive run of copies in the same grid order.
        const count=ids.length/sources.length;
        const remap=(id:CadDraftId)=>{
          const index=sources.indexOf(id);
          if(index<0)throw Error('Добавьте измеряемый объект в группу массива');
          return ids[index*count+i%count];
        };
        if(copy.source)copy.source=remap(copy.source);
        copy.links?.forEach(ref=>{if(ref)ref.id=remap(ref.id);});
      }
      return {...copy,id:ids[i]};
    });
    list.push(...copies);
    result.createdIds=ids;
    validateDraft(doc);
  } else if ((doc.kind === 'drawing' || doc.kind === 'fragment') && cmd.id==='draft.layers') {
    const {sheetId,layers}=cmd.payload;
    const target=doc.kind==='drawing' ? doc.sheets.find(s=>s.id===sheetId) : !sheetId ? doc : undefined;
    if (!target || !Array.isArray(layers)) throw Error('Нет листа или списка слоёв');
    target.layers=structuredClone(layers);
    validateDraft(doc);
  } else if ((doc.kind === 'drawing' || doc.kind === 'fragment')
    && (cmd.id === 'draft.create' || cmd.id === 'draft.update' || cmd.id === 'draft.delete')) {
    const list = draftEntities(doc,cmd.payload.sheetId);
    if (cmd.id === 'draft.create') {
      const id = createCadId<CadDraftId>('draft');
      list.push({ ...canonicalGeometry(structuredClone(cmd.payload.geometry)), id });
      result.createdIds = [id];
    } else {
      const id = cmd.payload.entityId, i = list.findIndex(e => e.id === id);
      if (i < 0) throw Error('Объект не найден');
      if (cmd.id === 'draft.update') {
        if (cmd.payload.geometry.type !== list[i].type) throw Error('Тип редактируемого объекта изменился');
        list[i] = { ...canonicalGeometry(structuredClone(cmd.payload.geometry)), id };
        for (const other of list) {
          other.links?.forEach((ref,k)=>{
            if (ref?.id===id) other.points[k]=resolveAnchor(list[i],ref);
          });
        }
      } else {
        // Remove dependent dimensions in the same undo frame.
        for (let k=list.length-1;k>=0;k--) if (list[k].id === id || list[k].source === id || list[k].links?.some(ref=>ref?.id===id)) list.splice(k,1);
      }
    }
    validateDraft(doc);
  } else if (cmd.id === 'text.edit' && doc.kind === 'text') {
    if (typeof cmd.payload.text !== 'string') throw Error('Недопустимый текст');
    doc.pages[0] = { ...doc.pages[0], text:cmd.payload.text };
  } else if (cmd.id === 'spec.rows' && doc.kind === 'specification') {
    const rows = cmd.payload.rows;
    if (!Array.isArray(rows) || rows.some(r => !Number.isInteger(r.quantity) || r.quantity <= 0 ||
      ![r.name,r.code,r.note].every(x => typeof x === 'string'))) throw Error('Проверьте строки спецификации');
    doc.sections[0] = { ...doc.sections[0], rows:structuredClone(rows) };
  } else if (cmd.id === 'assembly.component' && doc.kind === 'assembly') {
    const p = cmd.payload;
    if (p.op === 'add') {
      const { name, source, translation } = structuredClone(p.placement);
      if (source.kind !== 'part' || !source.projectId || !source.documentId || !Number.isSafeInteger(source.revision)
        || translation.length !== 3 || !translation.every(Number.isFinite)) throw Error('Проверьте компонент и его положение');
      const id = createCadId<CadOccurrenceId>('occ');
      doc.occurrences.push({ id, name, source, fixed:true, visible:true, suppressed:false,
        transform:{ translation, rotationQuaternion:[0,0,0,1] } });
      result.createdIds = [id];
    } else {
      const i = doc.occurrences.findIndex(o => o.id === p.id);
      if (i < 0 || doc.mates.some(m => m.occurrenceIds.includes(p.id))) throw Error('Компонент недоступен или имеет сопряжения');
      doc.occurrences.splice(i,1);
    }
  } else throw Error('Неверный тип документа');
  return result;
}
