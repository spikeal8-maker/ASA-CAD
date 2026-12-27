import { useContext, useLayoutEffect, useRef, useState } from 'react';
import { LocalEditorContext } from '../../launcher/LocalEditorContext';
import type { CadApplication } from '../../../contracts/application';
import type { DraftController } from './useDraftCommands';
import { useSectionRefresh, type Catalog, type Seed } from './sectionLinks';
import { SectionEditor } from './SectionEditor';
import { LoadSection, useLabSection, type LabSection } from './LabSection';
import './sheetSections.css';

export function useSheetSections(app:CadApplication,c:DraftController,dirty:boolean,prepare:(open:()=>void)=>Promise<void>){
  const local=useContext(LocalEditorContext);
  const source=useLabSection(app.getDocument(),c.sheet?.id);
  const [dialog,open]=useState<{seed?:Seed}>();
  useSectionRefresh(app,c,local,dirty,!!dialog||c.mode!=='select');
  return {commands:{'draft.section':{enabled:!!local||!!source||c.list.some(e=>!!e.sectionView),execute:()=>prepare(()=>open({}))}},
    onSheet:(seed:Seed)=>open({seed}),dialog:dialog&&<SectionDialog {...{app,c,local,source}} seed={dialog.seed} close={()=>open(undefined)}/>};
}

export type Props={app:CadApplication;c:DraftController;local:Catalog|null;seed?:Seed;close():void};
function SectionDialog(props:Props&{source:ReturnType<typeof useLabSection>}){
  const {app,c,seed,close,local,source}=props;
  const doc=app.getDocument();
  const views=(doc.kind==='fragment'?doc.entities:c.sheet?.entities??[]).filter(e=>e.sectionView);
  const ref=useRef<HTMLDialogElement>(null);
  const list=c.list.filter(e=>e.sectionKey&&e.sectionView);
  const [key,pick]=useState(seed?'':c.selected?.sectionKey??(!local&&!source?list[0]?.sectionKey:'')??'');
  const current=list.find(e=>e.sectionKey===key);
  const prior=current?.sectionView;
  const load=source&&!seed&&(!prior||!!prior.owner&&
    prior.part.id===source.ref.id&&prior.part.documentId===source.ref.documentId);
  const editor=(lab?:LabSection)=><SectionEditor key={key} {...props} lab={lab} current={current} views={views}/>;
  useLayoutEffect(()=>{const el=ref.current!;el.showModal();return ()=>el.close();},[]);
  return <dialog ref={ref} className="kd-stamp-dialog kd-section-form" aria-label="Сечение на листе" onCancel={close}>
    <header><strong>Сечение на листе</strong>
      {!seed&&!!list.length&&<select aria-label="Сечение" value={key} onChange={e=>pick(e.target.value)}>
        {(local||source)&&<option value="">Новое сечение</option>}
        {list.map(e=>{
          const v=e.sectionView!,l=v.layout?.letter;
          return <option key={e.id} value={e.sectionKey}>{l}–{l} · {v.part?.id?'ред. '+v.part.revision:'копия'}</option>;
        })}
      </select>}
      <button aria-label="Закрыть" onClick={close}>×</button></header>
    {load?<LoadSection source={source}>{lab=>lab||current?editor(lab):null}</LoadSection>:editor()}
  </dialog>;
}
