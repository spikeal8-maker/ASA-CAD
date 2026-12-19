import { useRef, useState } from 'react';
import type { ImportedProject } from './openDraft';

export function DraftFilePicker({onOpen,partOnly}:{partOnly?:boolean;onOpen(doc:ImportedProject):void}){
  const [picked,set]=useState<{doc:ImportedProject;note:string}>();
  const [error,warn]=useState('');
  const current=useRef(0);
  async function read(file:File){
    const id=++current.current;
    set(undefined);warn('');
    try{
      const {openDraft}=await import('./openDraft');
      const result=await openDraft(file);
      if(partOnly && (result.doc.kind!=='part'||result.doc.units!=='mm'))throw Error('Выберите деталь ASA-CAD в миллиметрах');
      if(id===current.current)set(result);
    }catch(e){if(id===current.current)warn((e as Error).message);}
  }
  return <section className="cad-import">
    <label>{partOnly?'Деталь ASA-CAD (.json)':'Деталь, чертёж ASA-CAD или текстовый DXF'}<input type="file" accept={partOnly?'.json':'.json,.dxf'} onChange={e=>{
      const file=e.target.files?.[0];if(file)void read(file);
    }}/></label>
    {error&&<p role="alert">{error}</p>}
    {picked&&<button type="button" onClick={()=>onOpen(picked.doc)}>
      <strong>Открыть копию · {picked.doc.title}</strong><span>{picked.note}</span>
    </button>}
  </section>;
}
