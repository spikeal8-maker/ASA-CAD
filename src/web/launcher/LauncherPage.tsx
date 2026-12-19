import React, { useRef,useState } from 'react';
import { documentNames } from '../CadDocumentPresentation';
import { LauncherArt } from './LauncherArt';
import './launcher.css';
import './workshop.css';
import { Blueprint } from './Blueprint';

import { editorTitle, type CadEditorMode } from '../../browser/editorModes';
export type LauncherModeId = CadEditorMode;

export interface LauncherPageProps {
  modes: readonly {
    id: LauncherModeId;
    title: string;
    description: string;
    available: boolean;
    status: string;
  }[];
  recent: readonly {
    id: string;
    title: string;
    mode: LauncherModeId;
    kind: keyof typeof documentNames;
    updatedAt?: string;
    legacy?: boolean;
  }[];
  onCreate(mode: LauncherModeId): void;
  onOpen(mode: LauncherModeId): void;
  onContinue(projectId: string, mode: LauncherModeId): void;
  onExercise?(name:'flange'|'slot'|'step'):Promise<void>;
  onSettings(): void;
  onBackup?(): void;
  error?: string;
}

type GlyphName = 'folder' | 'plus' | 'arrow' | 'settings' | 'backup';
const glyphPaths: Record<GlyphName, string> = {
  folder: 'M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Zm0 4h18',
  plus: 'M12 5v14M5 12h14',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
  settings: 'M4 7h16M4 17h16M9 4v6M15 14v6',
  backup: 'M12 3v12m-4-4 4 4 4-4M5 16v4h14v-4',
};

function Glyph({ name }: { name: GlyphName }) {
  return <svg className="asa-launcher-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={glyphPaths[name]} /></svg>;
}

function SavedDate({ value }: { value?: string }) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return <time dateTime={date.toISOString()}>{date.toLocaleString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</time>;
}

/** Presentation only: all navigation, identity and project data belong to the host. */
export function LauncherPage(props: LauncherPageProps) {
  const [query,find]=useState(''), [opening,setOpening]=useState(false);
  const filtered=props.recent.filter(p=>p.title.toLowerCase().includes(query.trim().toLowerCase()));
  const projects = useRef<HTMLElement>(null);
  function showProjects() {
    projects.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    projects.current?.focus({ preventScroll: true });
  }

  return (
    <div className="asa-launcher" data-testid="three-mode-launcher">
      <header className="asa-launcher-header">
        <div className="asa-launcher-brand" aria-label="ASA CAD">
          <svg className="asa-launcher-logo" viewBox="0 0 44 44" fill="none" aria-hidden="true"><rect width="44" height="44" rx="12" fill="#0B3558" /><path d="m22 9 12 7v13l-12 7-12-7V16L22 9Z" stroke="white" strokeWidth="1.7" /><path d="m10 16 12 7 12-7M22 23v13" stroke="#53D2E8" strokeWidth="1.7" /></svg>
          <span>ASA <strong>CAD</strong></span>
        </div>
        <nav className="asa-launcher-nav" aria-label="Главная навигация">
          <button type="button" className="asa-launcher-projects-link" aria-label="Мои проекты" onClick={showProjects}><Glyph name="folder" /><span>Мои проекты</span></button>
          <button type="button" className="asa-launcher-settings" aria-label="Настройки интерфейса" title="Настройки интерфейса" aria-haspopup="dialog" onClick={props.onSettings}><Glyph name="settings" /></button>
        </nav>
      </header>

      <main className="asa-launcher-main">
        <section className="asa-launcher-intro" aria-labelledby="asa-launcher-title">
          <p className="asa-launcher-eyebrow">Учебная мастерская</p>
          <h1 id="asa-launcher-title">Выберите редактор</h1>
        </section>

        {props.error && <div className="asa-launcher-error" role="alert">{props.error}</div>}

        <section className="asa-launcher-modes" aria-label="Три режима моделирования">
          {props.modes.map((mode) => (
            <article className={`asa-launcher-card asa-launcher-card-${mode.id}`} key={mode.id} aria-labelledby={`asa-mode-${mode.id}`}>
              <button type="button" className="asa-launcher-art" disabled={!mode.available} aria-label={`Выбрать ${mode.title}`} onClick={() => props.onCreate(mode.id)}>
                {mode.id==='kompas'?<Blueprint/>:<LauncherArt mode={mode.id} />}
              </button>
              <div className="asa-launcher-card-body">
                <span className="workshop-kind">{mode.id==='kompas'?'01  /  ЧЕРЧЕНИЕ И 3D':mode.id==='fusion'?'02  /  МОДЕЛИРОВАНИЕ':'03  /  КОНСТРУКТОР ФИГУР'}</span>
                <h2 id={`asa-mode-${mode.id}`}><button disabled={!mode.available} onClick={() => props.onCreate(mode.id)}>{mode.title}</button></h2>
                <p className="asa-launcher-description">{mode.description}</p>
                {!mode.available && <p className="asa-launcher-unavailable">{mode.status}</p>}
                <div className="asa-launcher-card-actions">
                  <button type="button" className="asa-launcher-create" aria-label={`Создать проект — ${mode.title}`} disabled={!mode.available} onClick={() => props.onCreate(mode.id)}><Glyph name="plus" /><span>Создать</span></button>
                  <button type="button" className="asa-launcher-open" aria-label={`Открыть проект — ${mode.title}`} disabled={!mode.available} onClick={() => props.onOpen(mode.id)}><Glyph name="folder" /><span>Открыть</span></button>
                </div>
              </div>
            </article>
          ))}
        </section>

        {props.onExercise&&<section className="workshop-lessons" aria-label="Учебные чертежи">
          <h2>Учебные чертежи</h2>
          {(['flange','slot','step'] as const).map(k=><button key={k} disabled={opening} type="button"
            onClick={async()=>{setOpening(true);try{await props.onExercise!(k);}finally{setOpening(false);}}}>
            <Blueprint sample={k}/><span><strong>{k==='step'?'Ступенчатая опора':k==='flange'?'Фланец':'Пластина с пазом'}</strong>
            <small>{k==='step'?'3D → По проекциям':k==='flange'?'Окружности и круговой массив':'Дуги, отрезки и размеры'}</small></span>
            <Glyph name="arrow"/>
          </button>)}
        </section>}

        <section className="asa-launcher-recent" ref={projects} tabIndex={-1} aria-labelledby="asa-recent-title">
          <div className="asa-launcher-section-heading">
            <div><h2 id="asa-recent-title">Недавние проекты</h2><p>Документы, сохранённые в этом браузере.</p></div>
            {!!props.recent.length&&<input type="search" aria-label="Найти проект" placeholder="Найти проект" value={query} onChange={e=>find(e.target.value)}/>}
            {props.onBackup && <button type="button" className="asa-launcher-backup" onClick={props.onBackup}><Glyph name="backup" /><span>Скачать резервную копию</span></button>}
          </div>
          {props.recent.length ? (
            <ul className="asa-launcher-project-list">
              {!filtered.length&&<li className="workshop-miss">Проектов с таким названием нет</li>}
              {filtered.map((project) => (
                <li key={`${project.mode}:${project.id}`}>
                  <button className="asa-launcher-project" type="button" aria-label={`Продолжить: ${project.title}`} onClick={() => props.onContinue(project.id, project.mode)}>
                    <span className="asa-launcher-project-icon"><Glyph name="folder" /></span>
                    <span className="asa-launcher-project-name"><strong title={project.title}>{project.title}</strong><span>{documentNames[project.kind]} · {editorTitle(project.mode)}{project.legacy ? ' · Из прежней версии' : ''}</span></span>
                    <SavedDate value={project.updatedAt} />
                    <span className="asa-launcher-continue">Продолжить<Glyph name="arrow" /></span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="asa-launcher-empty"><span><Glyph name="folder" /></span><div><h3>Здесь появятся ваши проекты</h3><p>Выберите редактор и создайте первый проект.</p></div></div>
          )}
        </section>

      </main>
    </div>
  );
}
