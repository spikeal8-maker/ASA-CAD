import { useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { modelLink } from '../../../application/ModelProjection';
import { reportCadFailure } from '../../../browser/LabDiagnostics';
import { previewSection } from '../../../browser/projectDrawing';
import type { CadDocument, CadPartDocument } from '../../../contracts/document';
import type { CadRenderModel } from '../../../contracts/render';
import { labPartSnapshot } from '../../../host/LabAssemblyParts';
import { LabMode } from '../../launcher/LabMode';
import { LocalEditorContext } from '../../launcher/LocalEditorContext';

/** Reading is deferred until the section dialog is actually opened. A link
 * in a shared/imported document alone cannot authorize a project lookup. */
export function useLabSection(doc:CadDocument,sheetId?:string){
  const lab=useContext(LabMode),local=useContext(LocalEditorContext);
  const owner=lab?.projectId??local?.session.active,verify=lab?.verify;
  // The application can replace modelReferences while retaining the same document.
  const link=owner&&doc.kind==='drawing'?modelLink(doc):undefined;
  return useMemo(()=>{
    if(!owner||!sheetId||!link||link.host!==(verify?'lab':'local')||link.projectId===owner)return;
    const {projectId:id,title,documentId,revision}=link;
    const read=async()=>{
      const source=verify?await labPartSnapshot({id,title},verify):{part:await local!.session.part(id,revision),revision};
      if(source.part.documentId!==documentId||source.revision!==revision)
        throw Error('Исходная деталь изменилась. Сначала обновите виды на чертеже.');
      return source.part;
    };
    return {owner,read,ref:{id,title,documentId,revision},layout:link.sheetId===sheetId?link.layout:undefined};
  },[sheetId,verify,owner,link?.host,link?.projectId,link?.documentId,link?.revision,link?.title,link?.sheetId,link?.layout]);
}

type Source=NonNullable<ReturnType<typeof useLabSection>>;
export type LabSection=Source&{part:CadPartDocument;model:CadRenderModel};

export function LoadSection({source,children}:{source:Source;children:(data?:LabSection)=>ReactNode}){
  const [data,set]=useState<LabSection>(),[error,warn]=useState('');
  const [attempt,retry]=useState(0);
  useEffect(()=>{
    let active=true;
    warn('');set(undefined);
    async function load(){
      const part=await source.read();
      if(!active)return;
      const model=await previewSection(part,.1);
      if(active)set({...source,part,model});
    }
    void load().catch(e=>{
      if(!active)return;
      reportCadFailure('source');
      warn(e instanceof Error?e.message:'Не удалось загрузить модель для сечения.');
    });
    return ()=>{active=false;};
  },[source,attempt]);
  if(error)return <div>
    <p role="alert">{error}</p>
    <button onClick={()=>retry(attempt+1)}>Повторить</button>
    {children()}
  </div>;
  if(!data||data.read!==source.read)return <p role="status">Строим сечение детали «{source.ref.title}»…</p>;
  return children(data);
}
