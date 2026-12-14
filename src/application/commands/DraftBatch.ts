import type {CadCommand,CadCommandResult} from '../../contracts/commands';
import {canonicalGeometry,draftEntities,validateDraft,type DraftDocument} from '../../contracts/drafting';
import {createCadId,type CadDraftId} from '../../contracts/ids';
import {bindGrid,editPattern} from './ProfileEdit';

export function draftBatch(doc:DraftDocument,cmd:CadCommand<'draft.batch'>):CadCommandResult{
  const result:CadCommandResult={ok:true,changed:true};
  const {sheetId,add,remove}=cmd.payload;
  const list=draftEntities(doc,sheetId);
  const sheet=doc.kind==='drawing'?doc.sheets.find(s=>s.id===sheetId):undefined;
  if(cmd.payload.profile){
    if(!sheet||add.length||remove.length)throw Error('Для массива нужен лист');
    editPattern(sheet,cmd.payload.profile);
    validateDraft(doc);
    return result;
  }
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
  if(cmd.payload.linkProfile){
    if(!sheet||!sources||!ids.length)throw Error('Нет образца');
    bindGrid(sheet,sources,ids);
  }
  result.createdIds=ids;
  validateDraft(doc);
  return result;
}