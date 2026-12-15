import { useContext, useLayoutEffect, useRef, useState } from 'react';
import { LocalEditorContext } from '../../launcher/LocalEditorContext';
import type { CadApplication } from '../../../contracts/application';
import type { DraftController } from './useDraftCommands';
import { useSectionRefresh, type Catalog, type Seed } from './sectionLinks';
import { SectionEditor } from './SectionEditor';
import './sheetSections.css';

export function useSheetSections(app:CadApplication,c:DraftController,dirty:boolean,prepare:(open:()=>void)=>Promise<void>){
  const local=useContext(LocalEditorContext);
  const [dialog,open]=useState<{seed?:Seed}>();
  useSectionRefresh(app,c,local,dirty,!!dialog||c.mode!=='select');
  return {commands:{'draft.section':{enabled:!!local,execute:()=>prepare(()=>open({}))}},
    onSheet:(seed:Seed)=>open({seed}),dialog:dialog&&<SectionDialog {...{app,c,local}} seed={dialog.seed} close={()=>open(undefined)}/>};
}

export type Props={app:CadApplication;c:DraftController;local:Catalog|null;seed?:Seed;close():void};
function SectionDialog(props:Props){
  const {c,seed,close}=props;
  const ref=useRef<HTMLDialogElement>(null);
  const list=c.list.filter(e=>e.sectionKey&&e.sectionView);
  const [key,pick]=useState(seed?'':c.selected?.sectionKey??'');
  const current=list.find(e=>e.sectionKey===key);
  useLayoutEffect(()=>{const el=ref.current!;el.showModal();return ()=>el.close();},[]);
  return <dialog ref={ref} className="kd-stamp-dialog kd-section-form" aria-label="Сечение на листе" onCancel={close}>
    <header><strong>Сечение на листе</strong>
      {!seed&&!!list.length&&<select aria-label="Сечение" value={key} onChange={e=>pick(e.target.value)}>
        <option value="">Новое сечение</option>
        {list.map(e=>{
          const v=e.sectionView!,l=v.layout?.letter;
          return <option key={e.id} value={e.sectionKey}>{l}–{l} · {v.part?.id?'ред. '+v.part.revision:'копия'}</option>;
        })}
      </select>}
      <button aria-label="Закрыть" onClick={close}>×</button></header>
    <SectionEditor key={key} {...props} current={current} views={list}/>
  </dialog>;
}
