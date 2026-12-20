import { SheetLink } from '../launcher/PartAssociation';
import { homeLabel, LabBrand } from '../launcher/LabBrand';
import { ProjectTabs } from '../launcher/ProjectTabs';
import {ActionShelf,CatalogToggle} from './ActionShelf';
import {objectPlane} from './useWorkKeys';
import { PaletteEdge } from './PaletteEdge';
import { Share, AccountTools } from './WorkspaceTools';
import './workshop.css';
import { useContext, useEffect, useRef, useState } from 'react';
import type { CadApplication } from '../../contracts/application';
import type { CadDocument } from '../../contracts/document';
import type { CadRenderModel } from '../../contracts/render';
import { WorkStage } from './WorkStage';
import type { CadViewportViewCommand } from '../CadViewport';
import type { CadUiAction } from '../CadUiAction';
import { useCadGoHome } from '../launcher/CadNavigation';
import { PartEditorSelect } from '../launcher/PartEditorSelect';
import { ShapePanel } from './ShapePanel';
import { LocalEditorContext } from '../launcher/LocalEditorContext';
import { serializeCadDocument, type CadPartDocument } from '../../contracts/document';
import { useShapeTool } from './useShapeTool';
import { ToolIcon, type Icon } from './ToolIcon';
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
    {(doc.kind==='drawing'||doc.kind==='fragment')&&<PartEditorSelect kind={doc.kind}/>}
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
    data-palette={palette} data-objects={o.items.length} data-selected={o.chosen.length}>
    <header>
      <button className="a3-home" aria-label={homeLabel()} onClick={home ?? undefined}>
        <LabBrand/>
      </button>
      {local && local.session.tabs.length > 1
        ? <div className="a3-documents"><ProjectTabs/></div>
        : <strong title={doc.title}>{doc.title}{dirty && ' *'}</strong>}
      <span>{dirty ? 'Есть изменения' : local ? 'Проект в браузере' : 'Проект ASA Lab'}</span>
      <PartEditorSelect />
      {button('system.save','Сохранить','save')}
      <AccountTools local={!!local} share={()=>share(true)}/>
    </header>
    {sharing&&<Share data={serializeCadDocument(doc)} title={doc.title} close={()=>share(false)} download={download}/>}
    <ActionShelf o={o} busy={busy||!!tool.draft||!!tool.direct.armed||tool.ruler.active||tool.surface.selecting||tool.wrap.active}>
      {local ? <button title="Создать проект" aria-label="Создать проект" disabled={busy} onClick={()=>local.choose('new',()=>{})}><ToolIcon name="add"/></button>
        : home && button('system.new','Создать проект','add')}
      {button('system.undo','Отменить','undo')}
      {button('system.redo','Повторить','redo')}
      <SheetLink/>
      <hr/>
      {o.available && !doc.features.length && !tool.draft && !tool.direct.armed && <ConstructionMode o={o} busy={busy}/>}
      {o.active && <ObjectBar o={o} busy={busy||!!tool.draft||!!tool.direct.armed} edit={tool.edit}/>}
      {!o.active&&<button disabled={busy || !tool.canRepeat} title="Повторить последнюю фигуру" aria-label="Повторить последнюю фигуру"
        onClick={tool.duplicate}><ToolIcon name="duplicate"/></button>}
      {o.active&&<button aria-label="Измерить расстояние" title="Измерить расстояние" disabled={busy||!!tool.draft}
        aria-pressed={tool.ruler.active} onClick={()=>{tool.direct.cancel();tool.surface.pick(false);o.tab('move');o.open(false);tool.ruler.toggle();}}>
        <ToolIcon name="tape"/></button>}
      {o.active&&<>
        <button aria-label="Плоскость на фигуре" title="Рабочая плоскость по основанию · E · Shift для верха"
          disabled={busy||!o.selection||!!tool.draft||!!tool.direct.armed} onClick={e=>objectPlane(tool,e.shiftKey)}>
          <ToolIcon name="shapePlane"/></button>
        <button aria-label="Опустить на плоскость" title="Опустить на плоскость · D" data-command-id="feature.objects"
          disabled={busy||!o.allowed||!!tool.draft||!!tool.direct.armed} onClick={o.drop}><ToolIcon name="down"/></button>
      </>}
      <button title="Показать сетку" aria-label="Показать сетку" aria-pressed={tool.grid}
        onClick={()=>tool.toggle(!tool.grid)}><ToolIcon name="grid"/></button>
      {!o.active && doc.bodies.length > 0 && !tool.draft && <button aria-label="Параметры детали" title="Параметры детали"
        aria-pressed={tool.show} onClick={()=>tool.inspect(!tool.show)}><i style={{background:tool.tint}}/><span>Деталь</span></button>}
      {local ? <button className="a3-import" aria-label="Открыть проект" title="Импорт проекта ASA CAD" disabled={busy}
        onClick={()=>local.choose('open',()=>{})}><ToolIcon name="open"/><span>Импорт</span></button>
        : home && button('system.open','Открыть проект','open')}
      <button className="a3-export" disabled={busy} aria-label="Скачать деталь" title="Скачать деталь ASA-CAD"
        onClick={download}><ToolIcon name="download"/><span>Экспорт</span></button>
      <button aria-label="Отправить" className="a3-send" title="Отправить копию" onClick={()=>share(true)}><ToolIcon name="send"/><span>Отправить</span></button>
    </ActionShelf>
    <CatalogToggle open={palette} toggle={()=>{
        tool.direct.cancel();
        if(o.active&&o.panel&&!tool.draft){o.open(false);reveal(true);return;}
        reveal(!palette);
    }}/>
    <WorkStage tool={tool} busy={busy} message={state.status==='error'?state.message??'Ошибка построения':busy?'Выполняется…':props.notice} viewCommand={props.viewCommand} requestView={props.requestView}/>
    {palette && <PaletteEdge/>}
    {palette && <ShapePanel {...props} tool={tool} selected={tool.selected} choose={tool.choose}/>}
    {o.active && o.panel && !tool.draft && !tool.ruler.active && <ObjectPanel o={o} wrap={tool.wrap.start} preview={tool.previewText} edit={tool.edit} busy={busy}/>}
    {(tool.draft || (!o.active && doc.bodies.length > 0 && tool.show)) && <Inspector {...props} {...tool}/>}
  </main>;
}
