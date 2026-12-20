import { useContext, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { createLabProject } from '../../host/createLabProject';
import { createCadMutationId } from '../../host/CadMutationId';
import { EditorChooser, type LabChoice } from './EditorChooser';
import { CadNavigationContext } from './CadNavigation';

export function LabNewProject({close, dirty, save}: {close():void; dirty:boolean; save():Promise<boolean>}) {
  const navigation = useContext(CadNavigationContext);
  const dialog = useRef<HTMLDialogElement>(null);
  const mutation = useRef<string | undefined>(undefined);
  const [choice,select]=useState<LabChoice>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useLayoutEffect(() => {
    if (!choice) return;
    const element = dialog.current!;
    element.showModal();
    const isolate = (e:KeyboardEvent) => {
      if (!element.open || !element.contains(e.target as Node)) return;
      e.stopImmediatePropagation();
      if (e.ctrlKey || e.metaKey || e.altKey) e.preventDefault();
    };
    window.addEventListener('keydown',isolate,true);
    return () => { window.removeEventListener('keydown',isolate,true); element.close(); };
  }, [choice]);
  if (!choice) return createPortal(<EditorChooser withKind choose={(editor,kind)=>select({editor,kind})} cancel={close}/>,document.body);
  async function create() {
    if (!navigation || busy) return;
    setBusy(true);
    setError('');
    try {
      if (dirty && !await save()) {
        setError('Не удалось сохранить текущий проект. Новый проект не создан.');
        return;
      }
      mutation.current ??= createCadMutationId();
      const projectId = await createLabProject(mutation.current,globalThis.fetch,choice);
      if (!dialog.current) return;
      close();
      await navigation.leaveLab({projectId});
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось создать проект.');
    } finally { setBusy(false); }
  }
  return createPortal(<dialog role="dialog" onKeyDown={e=>e.stopPropagation()} onKeyUp={e=>e.stopPropagation()}
    className="new-document-dialog launcher-project-dialog" ref={dialog}
    aria-labelledby="new-lab-project" aria-busy={busy}
    onCancel={e=>{e.preventDefault(); if(!busy)close();}}>
    <h2 id="new-lab-project">Новый проект ASA Lab</h2>
    <p>Создать отдельный проект в «Моих проектах»?</p>
    {dirty && <p>Сначала сохраним изменения в текущем проекте.</p>}
    {error && <p role="alert">{error}</p>}
    <div className="unsaved-changes-actions">
      <button disabled={busy} onClick={close}>Отмена</button>
      <button className="primary" disabled={busy} onClick={()=>void create()}>{dirty?'Сохранить и создать':'Создать проект'}</button>
    </div>
  </dialog>,document.body);
}
