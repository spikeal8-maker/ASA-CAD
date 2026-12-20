import type { CadEditorMode } from '../browser/editorModes';
import { createEmptyCadDocument, serializeCadDocument, type CadDocument } from '../contracts/document';
import { createCadMutationId } from './CadMutationId';

function asLabDocument(input:CadDocument,title:string): CadDocument {
  if(input.units!=='mm')throw Error('ASA Lab принимает документы в миллиметрах.');
  if(input.kind==='part'||input.kind==='drawing'||input.kind==='assembly')return {...input,title};
  // DXF imports use the local fragment grammar. Copy the editable geometry,
  // constraints and layers onto a new sheet without changing their scale.
  if(input.kind!=='fragment')throw Error('Выберите чертёж, деталь или сборку.');
  const drawing=createEmptyCadDocument('drawing',{title});
  const sheet=drawing.sheets[0];
  sheet.entities=input.entities; sheet.layers=input.layers;
  for(const key of ['features','equations','track','repeats','patterns'] as const)
    if(input[key]!==undefined) Object.assign(sheet,{[key]:input[key]});
  return drawing;
}

/** One operation per dialog. Retain the idempotency key if the server's reply
 * is lost. A changed title or document is a distinct operation. */
export class LabProjectCopy {
  private previous?:{source:string;key:string;body:string;document:CadDocument};
  async create(input:CadDocument, title:string, mode:CadEditorMode, verify:()=>Promise<string>,request=globalThis.fetch) {
    const name=title.trim();
    if(!name)throw Error('Введите название проекта.');
    const source=JSON.stringify([name,mode,serializeCadDocument(input)]);
    if(this.previous?.source!==source) {
      const document=asLabDocument(input,name);
      const editor=document.kind==='assembly'||(document.kind!=='part'&&mode==='vassalite')?'kompas':mode;
      document.metadata={...document.metadata,cadEditor:editor};
      const body=JSON.stringify({scope:'personal',module:'cad',title:name,
        cadKind:document.kind,cadEditor:editor,cadDocument:document});
      if(new TextEncoder().encode(body).length>8*1024*1024)
        throw Error('Проект превышает лимит ASA Lab в 8 МиБ. Сохраните исходный файл.');
      this.previous={source,key:createCadMutationId(),body,document};
    }
    const {key,body,document}=this.previous;
    await verify();
    const response=await request('/api/projects',{
      method:'POST',credentials:'same-origin',redirect:'error',
      headers:{'Content-Type':'application/vnd.asa.cad-project+json',Accept:'application/json','idempotency-key':key},body,
    });
    if(!response.ok)throw Error('Не удалось сохранить копию в ASA Lab. Проверьте документ и повторите попытку.');
    const {project,created}=await response.json();
    await verify();
    if(project?.moduleKey!=='cad'||project.scope!=='personal'||typeof project.id!=='string'||!/^[\w-]+$/.test(project.id))
      throw Error('ASA Lab не подтвердила создание нового проекта.');
    if(this.previous?.key===key)this.previous=undefined;
    return {projectId:project.id as string,created:created===true,document};
  }
}
