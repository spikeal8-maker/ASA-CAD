import { useEffect, useRef, useState } from 'react';
import type { CadApplication } from '../../contracts/application';
import type { CadDocument } from '../../contracts/document';
import type { CadRenderModel } from '../../contracts/render';
import { CadViewport, type CadViewportViewCommand } from '../CadViewport';
import type { CadUiAction } from '../CadUiAction';
import { useCadGoHome } from '../launcher/CadNavigation';
import { PartEditorSelect } from '../launcher/PartEditorSelect';
import { ShapePanel } from './ShapePanel';
import './editor.css';

interface Props {
  app: CadApplication;
  doc: CadDocument;
  model: CadRenderModel | null;
  dirty: boolean;
  action(id: string): CadUiAction;
  notice: string;
  setNotice(message: string): void;
  viewCommand: CadViewportViewCommand;
  requestView(view: CadViewportViewCommand['view']): void;
  clearSelection(): void;
}

const views = [
  ['isometric', 'Изометрия', '◇'], ['top', 'Сверху', '▤'], ['front', 'Спереди', '▣'],
  ['fit', 'Показать всё', '⛶'], ['zoom-in', 'Приблизить', '+'], ['zoom-out', 'Отдалить', '−'],
] as const;

export function Asa3DEditor(props: Props) {
  const { doc, app, dirty, model, action } = props;
  const home = useCadGoHome();
  const locked = useRef(false);
  const [busy, setBusy] = useState(false);
  const state = app.getState().recompute;

  async function run(operation: () => void | Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    try { await operation(); }
    catch (error) { props.setNotice(error instanceof Error ? error.message : 'Операция не выполнена'); }
    finally { locked.current = false; setBusy(false); }
  }
  useEffect(() => {
    if (doc.kind !== 'part' || doc.units !== 'mm') return;
    const keydown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.altKey || !(event.ctrlKey || event.metaKey)
        || document.querySelector('dialog[open]') || (event.target instanceof Element &&
          event.target.closest('input,textarea,select,[contenteditable]'))) return;
      const id = event.code === 'KeyS' ? 'system.save' : event.code === 'KeyY' ||
        (event.code === 'KeyZ' && event.shiftKey) ? 'system.redo' : event.code === 'KeyZ' ? 'system.undo' : null;
      if (!id) return;
      event.preventDefault();
      const command = action(id);
      if (command.enabled && !event.repeat) void run(command.execute);
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  });

  if (doc.kind !== 'part') return <main className="cad-startup">
    <h1>ASA 3D открывает только детали</h1>
    <p>Выберите другой редактор для этого документа.</p>
    <button onClick={home ?? undefined}>На главную</button>
  </main>;

  if (doc.units !== 'mm') return <main className="cad-startup">
    <h1>ASA 3D поддерживает детали в миллиметрах</h1>
    <p>Единицы этой детали — {doc.units}. Выберите другой редактор. Единицы и размеры сохранятся.</p>
    <PartEditorSelect />
    <button onClick={home ?? undefined}>На главную</button>
  </main>;

  const button = (id: string, label: string, icon: string) => {
    const command = action(id);
    return <button aria-label={label} title={label} data-command-id={id} disabled={busy || !command.enabled}
      onClick={() => void run(command.execute)}>{icon}</button>;
  };
  return <main className="cad-app a3-editor" data-document-kind="part" data-sketch-count={doc.sketches.length}
    data-feature-count={doc.features.length} data-recompute-status={state.status} data-document-dirty={dirty}>
    <header>
      <button className="a3-home" aria-label="ASA CAD — на главную" onClick={home ?? undefined}>
        <b>A</b><span>ASA 3D</span>
      </button>
      <strong title={doc.title}>{doc.title}{dirty && ' *'}</strong>
      <PartEditorSelect />
      <div className="a3-actions">
        {button('system.undo', 'Отменить', '↶')}
        {button('system.redo', 'Повторить', '↷')}
        {button('system.save', 'Сохранить', 'Сохранить')}
      </div>
    </header>
    <section className="a3-stage" aria-label="Рабочая плоскость">
      <CadViewport model={model} referencePlanes={['XY']} viewCommand={props.viewCommand} />
      <nav aria-label="Камера">{views.map(([view, title, icon]) =>
        <button key={view} aria-label={title} title={title} onClick={() => props.requestView(view)}>{icon}</button>
      )}</nav>
      <span className="a3-plane">XY · 200 × 200 мм</span>
    </section>
    <ShapePanel doc={doc} app={app} busy={busy} run={run} clearSelection={props.clearSelection}
      setNotice={props.setNotice} model={model} />
    <footer><span role="status">{state.status === 'error' ? state.message : busy ? 'Выполняется…' : props.notice}</span>
      <span>Правая кнопка — вращение · Колесо — масштаб</span>
    </footer>
  </main>;
}
