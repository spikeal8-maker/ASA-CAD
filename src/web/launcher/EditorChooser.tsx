import { useLayoutEffect, useRef, useState } from 'react';
import { CAD_MODES, type CadEditorMode } from '../../browser/editorModes';
import { LauncherArt } from './LauncherArt';
import './lab-project.css';

export type LabKind='part'|'drawing'|'assembly';
export type LabChoice={editor:CadEditorMode;kind:LabKind};
type Props = { choose(mode:CadEditorMode,kind:LabKind):void; cancel():void; withKind?:boolean };
const kinds = [['part','3D-модель'],['drawing','Чертёж'],['assembly','Сборка']] as const;

/** Mounted over the host portal. No file, project, account or history access. */
export function EditorChooser({choose,cancel,withKind}:Props) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [kind,setKind]=useState<LabKind>('part');
  useLayoutEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  const modes=CAD_MODES.filter(m=>m.available && (kind==='part'||m.id==='kompas'||(kind==='drawing'&&m.id==='fusion')));
  return <dialog ref={dialog} className="lab-chooser" aria-label="Выберите редактор"
    onClick={e=>{ if(e.target===dialog.current)cancel(); }}
    onCancel={e=>{e.preventDefault();cancel();}}>
    <section>
      <header>
        <h2>{withKind?'Новый проект':'Выберите редактор'}</h2>
        <button type="button" aria-label="Закрыть выбор редактора" onClick={cancel}>×</button>
      </header>
      {withKind&&<div role="group" className="lab-kind" aria-label="Тип документа">
        {kinds.map(([key,label])=><button type="button" key={key} aria-pressed={kind===key} onClick={()=>setKind(key)}>{label}</button>)}
      </div>}
      <div className="lab-choices" data-count={modes.length}>
        {modes.map(m=>
          <article key={m.id}>
            <LauncherArt mode={m.id} choose={()=>choose(m.id,kind)}/>
            <button className="lab-enter" type="button" onClick={()=>choose(m.id,kind)}>
              <strong>{m.title}</strong><span>{kind==='assembly'?'Разместить детали в сборке':kind==='drawing'?'Создать чертёж на листе':m.description}</span>
            </button>
          </article>)}
      </div>
    </section>
  </dialog>;
}
