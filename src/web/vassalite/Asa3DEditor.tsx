import {SelectionFrame} from './SelectionFrame';
import { Share, AccountTools, Feedback } from './WorkspaceTools';
import './workshop.css';
import { FieldControls } from './Surface';
import { ResizeHandles } from './ResizeHandles';
import { useContext, useEffect, useRef, useState } from 'react';
import type { CadApplication } from '../../contracts/application';
import type { CadDocument } from '../../contracts/document';
import type { CadRenderModel } from '../../contracts/render';
import { CadViewport, type CadViewportViewCommand } from '../CadViewport';
import type { CadUiAction } from '../CadUiAction';
import { useCadGoHome } from '../launcher/CadNavigation';
import { PartEditorSelect } from '../launcher/PartEditorSelect';
import { ShapePanel } from './ShapePanel';
import { LocalEditorContext } from '../launcher/LocalEditorContext';
import { serializeCadDocument, type CadPartDocument } from '../../contracts/document';
import { useShapeTool } from './useShapeTool';
import { ToolIcon, ViewTools, type Icon } from './ToolIcon';
import { Inspector } from './Inspector';
import { ConstructionMode, ObjectBar, ObjectPanel } from './ObjectControls';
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

export function Asa3DEditor(props: Props) {
  const { doc, action } = props;
  const home = useCadGoHome();
  const locked = useRef(false);
  const [busy, setBusy] = useState(false);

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

  return <Workspace key={doc.documentId} {...props} doc={doc} run={run} busy={busy} />;
}

function Workspace(props: Props & { doc: CadPartDocument; busy: boolean; run(operation: () => void | Promise<void>): Promise<void> }) {
  const { doc, app, dirty, action, busy, run } = props;
  const home = useCadGoHome();
  const local = useContext(LocalEditorContext);
  const [palette, reveal] = useState(true);
  const [sharing,share]=useState(false);
  const state = app.getState().recompute;
  const tool = useShapeTool(props);
  const o=tool.objects;
  const pointer=tool.surface.selecting?tool.surface.place:tool.ruler.active?tool.ruler.measure:tool.draft?tool.place:o.active?o.pointer:undefined;
  const button = (id: string, label: string, icon: Icon) => {
    const command = action(id);
    return <button aria-label={label} title={label} data-command-id={id} disabled={busy || !command.enabled}
      onClick={() => void run(command.execute)}><ToolIcon name={icon}/>{id === 'system.save' && <span>{label}</span>}</button>;
  };
  const download = () => {
    const file = new Blob([serializeCadDocument(doc)], {type:'application/json'});
    const link = document.createElement('a');
    link.download = doc.title + '.asa-cad.json';
    link.href = URL.createObjectURL(file);
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  };
  return <main className="cad-app a3-editor" data-document-kind="part" data-sketch-count={doc.sketches.length}
    data-feature-count={doc.features.length} data-recompute-status={state.status} data-document-dirty={dirty}
    data-palette={palette}>
    <header>
      <button className="a3-home" aria-label="ASA CAD — на главную" onClick={home ?? undefined}>
        <svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true">
          <path fill="#ff6939" d="M2 10 18 1 34 10 18 19Z"/>
          <path fill="#049fd3" d="M2 11 17 20V35L2 26Z"/>
          <path fill="#156ed7" d="M19 20 34 11V26L19 35Z"/>
        </svg><span>ASA 3D</span>
      </button>
      <strong title={doc.title}>{doc.title}{dirty && ' *'}</strong>
      <span>{dirty ? 'Есть изменения' : local ? 'Проект в браузере' : 'Проект ASA Lab'}</span>
      <PartEditorSelect />
      {button('system.save','Сохранить','save')}
      <AccountTools local={!!local} share={()=>share(true)}/>
    </header>
    {sharing&&<Share data={serializeCadDocument(doc)} title={doc.title} close={()=>share(false)} download={download}/>}
    <div className="a3-actions" role="toolbar" aria-label="Инструменты">
      {local && <>
        <button title="Создать проект" aria-label="Создать проект" disabled={busy} onClick={()=>local.choose('new',()=>{})}><ToolIcon name="add"/></button>

      </>}
      {button('system.undo','Отменить','undo')}
      {button('system.redo','Повторить','redo')}
      <hr/>
      {o.available && !doc.features.length && !tool.draft && <ConstructionMode o={o} busy={busy}/>}
      {o.active && <ObjectBar o={o} busy={busy||!!tool.draft} edit={tool.edit}/>}
      {!o.active&&<button disabled={busy || !tool.canRepeat} title="Повторить последнюю фигуру" aria-label="Повторить последнюю фигуру"
        onClick={tool.duplicate}><ToolIcon name="duplicate"/></button>}
      <button title="Показать сетку" aria-label="Показать сетку" aria-pressed={tool.grid}
        onClick={()=>tool.toggle(!tool.grid)}><ToolIcon name="grid"/></button>
      {!o.active && doc.bodies.length > 0 && !tool.draft && <button aria-label="Параметры детали" title="Параметры детали"
        aria-pressed={tool.show} onClick={()=>tool.inspect(!tool.show)}><i style={{background:tool.tint}}/><span>Деталь</span></button>}
      {local&&<button className="a3-import" aria-label="Открыть проект" title="Импорт проекта ASA CAD" disabled={busy}
        onClick={()=>local.choose('open',()=>{})}><ToolIcon name="open"/><span>Импорт</span></button>}
      <button className="a3-export" disabled={busy} aria-label="Скачать деталь" title="Скачать деталь ASA-CAD"
        onClick={download}><ToolIcon name="download"/><span>Экспорт</span></button>
      <button className="a3-send" title="Отправить копию" onClick={()=>share(true)}><ToolIcon name="send"/><span>Отправить</span></button>
      <button className="a3-collapse" aria-label="Каталог фигур" aria-expanded={palette} onClick={()=>{
        if(o.active&&o.panel&&!tool.draft){o.open(false);reveal(true);return;}
        if ((tool.draft || (!o.active&&doc.bodies.length && tool.show)) && matchMedia('(max-width:800px),(max-height:520px)').matches) {
          tool.close(); reveal(true);
        } else reveal(!palette);
      }}>
        <span>Фигуры</span><ToolIcon name={palette ? 'show' : 'hide'}/></button>
    </div>
    <section className="a3-stage" aria-label="Рабочая плоскость"
      onPointerDownCapture={pointer} onPointerMoveCapture={tool.surface.selecting||tool.ruler.active?undefined:pointer}
        onPointerUpCapture={o.pointer} onPointerCancelCapture={o.pointer}
        onClickCapture={e=>{if((o.active || tool.draft || tool.ruler.active) && e.target instanceof HTMLCanvasElement)e.stopPropagation();}}>
      <CadViewport model={tool.scene} onBodySelect={o.active?undefined:id=>tool.inspect(!!id)} referencePlanes={['XY']} sceneTool={tool.attach} viewCommand={props.viewCommand} />
      {tool.draft && !busy && <ResizeHandles grips={tool.grips} draft={tool.draft} modify={tool.modify} step={tool.step || .01}/>}
      {o.active&&o.allowed&&!tool.ruler.active&&!tool.surface.selecting&&!tool.draft&&
        !o.chosen.some(i=>i.hidden)&&<SelectionFrame o={o} frame={tool.frame} step={tool.step}/>}
      {tool.ruler.overlay}
      <ViewTools cube={tool.cube} request={props.requestView}/>
      <FieldControls surface={tool.surface}/>
      <label className="a3-snap"><span>Сетка шаговой привязки</span><select aria-label="Шаг сетки" value={tool.step} onChange={e=>tool.snap(Number(e.target.value))}>
        <option value={0}>Откл.</option>{[.1,.25,.5,1,2,5,10].map(n=><option key={n} value={n}>{n.toLocaleString("ru-RU",{minimumFractionDigits:1})} мм</option>)}
      </select></label>
    </section>
    {palette && <ShapePanel {...props} tool={tool} selected={tool.selected} choose={tool.choose}/>}
    {o.active && o.panel && !tool.draft && !tool.ruler.active && <ObjectPanel o={o} edit={tool.edit} busy={busy}/>}
    {(tool.draft || (!o.active && doc.bodies.length > 0 && tool.show)) && <Inspector {...props} {...tool}/>}
    <Feedback value={state.status === 'error' ? state.message??'Ошибка построения' : busy ? 'Выполняется…' : props.notice}/>
  </main>;
}
