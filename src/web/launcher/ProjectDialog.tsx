import { DraftFilePicker } from './DraftFilePicker';
import type { ImportedProject } from './openDraft';
import { useState } from 'react';
import type { DrawingTemplate } from '../../contracts/drawingTemplate';
import type { CadEditorMode } from '../../browser/editorModes';
import type { CadDocumentKind } from '../../contracts/document';
import type { LocalCadProject } from '../../host/LocalCadProjects';
import { editorTitle } from '../../browser/editorModes';
import { documentNames } from '../CadDocumentPresentation';
import { DocumentKinds, DocumentModal } from '../NewDocumentDialog';

const suggested = { part:'Новая деталь', assembly:'Новая сборка', drawing:'Новый чертеж', fragment:'Новый фрагмент',
  text:'Новый текстовый документ', specification:'Новая спецификация' };

export function ProjectDialog(props: {
  initialKind?:CadDocumentKind;
  onImport(doc:ImportedProject):void;
  error: string; kind: 'new' | 'open'; mode: CadEditorMode; projects: LocalCadProject[];
  onCreate(title: string, kind: CadDocumentKind, template:DrawingTemplate): void; onOpen(id: string): void; onClose(): void;
}) {
  const shapes = props.mode === 'vassalite';
  const [kind, select] = useState<CadDocumentKind>(shapes ? 'part' : props.initialKind ?? 'part');
  const [custom, rename] = useState<string>();
  const [template,setTemplate]=useState<DrawingTemplate>('a4-portrait');
  const base=kind==='drawing' && template==='plate' ? 'Монтажная пластина' : suggested[kind];
  const taken=new Set(props.projects.map(p=>p.title));
  let proposal=base;
  for(let n=2;(kind==='drawing'||kind==='fragment')&&taken.has(proposal);n++)proposal=base+' '+n;
  const title=custom??proposal;
  const kompas = props.mode === 'kompas';
  const projects = props.projects.filter(p => kompas || p.kind === 'part' || (!shapes && (p.kind === 'drawing' || p.kind === 'fragment')));
  return <DocumentModal title={`${props.kind === 'new' ? 'Создать проект' : 'Открыть проект'} · ${editorTitle(props.mode)}`} onClose={props.onClose}>
    {props.kind === 'new' ? <form onSubmit={event => { event.preventDefault(); props.onCreate(title, kind, template); }}>
      {shapes ? <p>Создайте деталь на рабочей плоскости.</p> : kompas ? <DocumentKinds selected={kind} choose={select} /> : <label>Тип документа<select value={kind} onChange={e=>select(e.target.value as CadDocumentKind)}>
        <option value="part">Деталь</option><option value="drawing">Чертёж</option><option value="fragment">Фрагмент</option>
      </select></label>}
      <div className="cad-picker-options">
      {kind==='drawing' && <label>Шаблон чертежа<select value={template} onChange={e=>setTemplate(e.target.value as DrawingTemplate)}>
        <option value="a4">А4 · альбомный</option>
        <option value="a4-portrait">А4 · книжный</option>
        <option value="a3">А3 · альбомный</option>
        <option value="plate">Учебный пример · Монтажная пластина</option>
      </select></label>}
      <label>Название проекта<input aria-label="Название проекта" value={title} maxLength={120} required
        onFocus={event => event.target.select()} onChange={event => rename(event.target.value)} /></label>
      </div>
      {props.error && <p role="alert">{props.error}</p>}
      <footer><span>{props.initialKind?'Новая вкладка · текущий документ сохранится в браузере':'Сохранение в этом браузере'}</span>
        <button type="button" onClick={props.onClose}>Отмена</button>
        <button className="primary" type="submit" disabled={!title.trim()}>Создать и открыть</button></footer>
    </form> : <div className="cad-picker-list">
      <DraftFilePicker partOnly={shapes} onOpen={props.onImport}/>
      {props.error&&<p role="alert">{props.error}</p>}
      {projects.length ? projects.map(p => <button type="button" key={p.id} onClick={() => props.onOpen(p.id)}>
        <strong>{p.title}</strong><span>{documentNames[p.kind]} · {p.legacy ? 'Из прежней версии' : editorTitle(p.mode)}</span>
      </button>) : <p>{shapes ? 'Пока нет сохранённых деталей.' : 'Здесь появятся сохранённые документы.'}</p>}
    </div>}
  </DocumentModal>;
}
