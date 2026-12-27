import type { ContextType } from 'react';
import { localCadEditorPath } from '../../../browser/editorModes';
import type { ModelSource, Projection } from '../../../contracts/partProjection';
import { labParts, labPartSnapshot, type LabPartChoice } from '../../../host/LabAssemblyParts';
import type { CadNavigationContext } from '../../launcher/CadNavigation';
import type { LabMode } from '../../launcher/LabMode';
import type { LocalEditorContext } from '../../launcher/LocalEditorContext';

export function projectionSource(lab:ContextType<typeof LabMode>,local:ContextType<typeof LocalEditorContext>,
  navigation:ContextType<typeof CadNavigationContext>){
  const owner=lab?.projectId??local?.session.active,host=lab?'lab':'local';
  if(!owner||!navigation||!lab&&!local)return;
  async function choices():Promise<LabPartChoice[]>{
    const rows=lab?await labParts(lab.verify):
      local!.projects().filter(p=>p.kind==='part'&&!p.legacy);
    return rows.filter(p=>p.id!==owner);
  }
  async function read(id:string,link?:Projection){
    if(link&&(link.host!==host||link.projectId!==id))throw Error('Откройте чертёж в исходном хранилище.');
    // The own-preview endpoint checks both personal and classroom access.
    // Do not download the full personal catalogue again on every focus.
    const row=lab&&link&&id!==owner?{id,title:link.title}:(await choices()).find(p=>p.id===id);
    if(!row)throw Error('Модель не найдена в личных проектах. Виды остались на листе.');
    const localPart=lab?undefined:local!.projects().find(p=>p.id===id);
    const {part,revision}=lab?await labPartSnapshot(row,lab.verify):{
      part:await local!.session.part(id,localPart!.revision),revision:localPart!.revision};
    if(link&&(part.documentId!==link.documentId||revision<link.revision))
      throw Error('Исходная модель заменена или открыта более ранняя версия. Виды не изменены.');
    const source:ModelSource={kind:'part',host,projectId:id,documentId:part.documentId,units:part.units,title:row.title,revision};
    return {part,source,localPart};
  }
  async function open(link:Projection){
    const {localPart}=await read(link.projectId,link);
    // Both paths go through the editor's existing unsaved-changes guard.
    if(lab)await navigation!.leaveLab({projectId:link.projectId});
    else if(localPart){
      const tab=local!.session.tabs.find(p=>p.id===localPart.id);
      if(tab)local!.session.focus(tab);
      else await navigation!.go(localCadEditorPath(localPart.mode,localPart.id),undefined,true);
    }
  }
  return {owner,choices,read,open};
}
