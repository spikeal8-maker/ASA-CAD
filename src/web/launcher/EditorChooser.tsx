import { useLayoutEffect, useRef } from 'react';
import { CAD_MODES, type CadEditorMode } from '../../browser/editorModes';
import { LauncherArt } from './LauncherArt';
import './lab-project.css';

type Props = { choose(mode:CadEditorMode):void; cancel():void };

/** Mounted over the host portal. No file, project, account or history access. */
export function EditorChooser({choose,cancel}:Props) {
  const dialog=useRef<HTMLDialogElement>(null);
  useLayoutEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  return <dialog ref={dialog} className="lab-chooser" aria-label="Выберите редактор"
    onClick={e=>{ if(e.target===dialog.current)cancel(); }}
    onCancel={e=>{e.preventDefault();cancel();}}>
    <section>
      <header>
        <h2>Выберите редактор</h2>
        <button type="button" aria-label="Закрыть выбор редактора" onClick={cancel}>×</button>
      </header>
      <p>Редактор можно сменить во время работы над моделью.</p>
      <div className="lab-choices">
        {CAD_MODES.filter(m=>m.available).map(m=>
          <article key={m.id}>
            <LauncherArt mode={m.id} choose={()=>choose(m.id)}/>
            <button className="lab-enter" type="button" onClick={()=>choose(m.id)}>
              <strong>{m.title}</strong><span>{m.description}</span>
            </button>
          </article>)}
      </div>
    </section>
  </dialog>;
}
