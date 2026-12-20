import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { createCadMutationId as projectId } from '../../host/CadMutationId';
import type { ImportedProject } from './openDraft';
import type { DrawingTemplate } from '../../contracts/drawingTemplate';
import { CAD_MODES, localCadEditorPath, type CadEditorMode, type CadLaunchMode } from '../../browser/editorModes';
import { parseCadClientRoute, type CadClientRoute } from '../../browser/routes';
import { LocalCadProjects, localCadProjectRecoveryKey, type LocalCadProject } from '../../host/LocalCadProjects';
import { AsaLabCadProjectHost } from '../../host/AsaLabCadProjectHost';
import { EditorModeContext } from '../EditorMode';
import { useUiScaleSettingsOpen } from '../UiScaleSettings';
import { linkedDrawingHost } from '../../browser/LinkedDrawingHost';
import { PartAssociation, type LinkMessage } from './PartAssociation';
import { useProjectTabs } from './useProjectTabs';
import { LocalEditorContext } from './LocalEditorContext';
import { LabMode, LabProject } from './LabProject';
import { LauncherPage } from './LauncherPage';
import { ProjectDialog } from './ProjectDialog';
import { CadNavigationContext, useCadNavigation } from './CadNavigation';
import { downloadLocalCadBackup } from './backup';
import './editor-navigation.css';

// Name the lazy entry: an anonymous async chunk can receive id 0, which the
// Rspack CSS runtime treats as an already-loaded runtime chunk and skips.
const Editor = lazy(() => import(/* webpackChunkName: "app" */ '../App').then(module => ({ default: module.App })));

export function LauncherApp() {
  const navigation = useCadNavigation(), settings = useUiScaleSettingsOpen();
  const catalog = useMemo(() => new LocalCadProjects(), []);
  const route = parseCadClientRoute(navigation.pathname);
  const session=useProjectTabs(route,navigation,catalog);
  const [recent, setRecent] = useState<LocalCadProject[]>([]), [error, setError] = useState('');
  const [createError, showError] = useState('');
  const [dialog, setDialog] = useState<{ kind: 'new' | 'open'; mode: CadEditorMode; reopen?: () => void } | null>(null);
  const refresh = () => {
    try {
      const unreadable: string[] = [];
      setRecent(catalog.list(id => unreadable.push(id)));
      setError(unreadable.length
        ? `Не удалось прочитать проектов: ${unreadable.length}. Остальные доступны. Скачайте резервную копию, чтобы сохранить исходные данные.` : '');
    }
    catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
  };
  useEffect(() => {
    document.title = route.kind === 'launcher' ? 'ASA CAD — Выбор редактора' : 'ASA CAD — Редактор';
    if (route.kind === 'launcher') refresh();
  }, [navigation.pathname]);
  useEffect(() => {
    const update = () => { if (parseCadClientRoute(navigation.pathname).kind === 'launcher') refresh(); };
    window.addEventListener('storage', update); window.addEventListener('focus', update);
    return () => { window.removeEventListener('storage', update); window.removeEventListener('focus', update); };
  }, [navigation.pathname]);
  const launch = (kind: 'new' | 'open', mode: CadLaunchMode, reopen?: () => void) => {
    if (!CAD_MODES.some(entry => entry.id === mode && entry.available && entry.launch.kind === 'local')) {
      setError('Редактор недоступен.'); return;
    }
    refresh(); showError(''); setDialog({ kind, mode, reopen });
  };
  const open = (id: string, mode: CadEditorMode) => {
    setDialog(null);
    if (route.kind === 'local-editor' && route.projectId === id && route.mode === mode) { dialog?.reopen?.(); return; }
    void navigation.go(localCadEditorPath(mode, id),undefined,session?.switchTab);
  };
  const create = (title: string, kind: LocalCadProject['kind'], template:DrawingTemplate, imported?:ImportedProject) => {
    if (!dialog) return;
    let id: string;
    try { id = projectId(); } catch (reason) { showError(String(reason)); return; }
    let failed = false;
    void navigation.go(localCadEditorPath(dialog.mode, id), () => {
      try { if(imported)catalog.copyDraft(imported,id,title.slice(0,120),dialog.mode);else catalog.create(dialog.mode,title,kind,id,template); return true; }
      catch (reason) { failed = true; showError('Не удалось создать проект. ' + String(reason)); return false; }
    },session?.switchTab).then(() => { if (!failed) setDialog(null); });
  };
  const identity = route.kind === 'local-editor' ? `local:${route.projectId}`
    : route.kind === 'editor' ? `server:${route.projectId}` : navigation.pathname;
  return <CadNavigationContext.Provider value={navigation}>
    {route.kind === 'launcher' ? <LauncherPage modes={CAD_MODES} recent={recent} error={error}
      onExercise={async name=>{
        try{
          const {migrateCadDocument}=await import('../../contracts/migrations');
          const doc=name==='step'?(await import('./steppedBlock')).steppedBlock():
            migrateCadDocument(JSON.stringify((name==='flange'?await import('./flange.json'):await import('./slot.json')).default));
          if(doc.kind!=='drawing')throw Error('Не удалось прочитать чертёж');
          const id=projectId();
          const titles=new Set(catalog.list(()=>undefined).map(p=>p.title));
          let title=doc.title;
          for(let i=2;titles.has(title);i++)title=doc.title+' '+i;
          await navigation.go(localCadEditorPath('kompas',id),()=>{catalog.copyDraft(doc,id,title);return true;});
        }catch(reason){setError(String(reason));}
      }}
      onCreate={mode => launch('new', mode)} onOpen={mode => launch('open', mode)} onContinue={open}
      onSettings={settings} onBackup={() => {
        void downloadLocalCadBackup(catalog).then(result => setError(result.complete
          ? '' : `Создана частичная резервная копия: ${result.errors.map(error => error.message).join('; ')}`))
          .catch(reason => setError(`Резервная копия не создана: ${String(reason)}`));
      }} />
      : route.kind === 'unknown' ? <Unavailable title="Страница не найдена" onHome={() => void navigation.go('/')} />
      : route.kind === 'viewer' ? <Unavailable title="Просмотр опубликованной версии пока не подключён"
        detail="Этот адрес сохранён для интеграции с ASA Lab. Редактируемый локальный проект вместо версии не открывается."
        onHome={() => void navigation.go('/')} />
      : <EditorBoundary key={identity} onHome={() => void navigation.go('/')}>
        <LocalEditorContext.Provider value={route.kind === 'local-editor' ? {
          session:session!,
          choose: (kind, reopen) => launch(kind, route.mode, reopen), projects: () => catalog.list(() => undefined),
        } : null}>
          {route.kind === 'editor'
            ? <LabProject projectId={route.projectId}><ProjectEditor route={route} catalog={catalog} /></LabProject>
            : <ProjectEditor route={route} catalog={catalog} />}
        </LocalEditorContext.Provider>
      </EditorBoundary>}
    {dialog && <ProjectDialog initialKind={session?.switchTab?session.tabs.find(t=>t.id===session.active)?.kind:undefined} {...dialog} onImport={doc=>create(doc.title,doc.kind,'a4',doc)} error={createError} projects={recent} onCreate={create}
      onOpen={id => open(id, dialog.mode)} onClose={() => setDialog(null)} />}
  </CadNavigationContext.Provider>;
}

function ProjectEditor({ route, catalog }: { route: CadClientRoute; catalog: LocalCadProjects }) {
  const lab = React.useContext(LabMode);
  const mode = route.kind === 'local-editor' ? route.mode : lab?.mode ?? 'kompas';
  const [message,report]=useState<LinkMessage>();
  const modeRef = useRef(mode); modeRef.current = mode;
  const projectId = route.kind === 'local-editor' || route.kind === 'editor' ? route.projectId : null;
  // Presentation changes keep this host, App instance, CadDocument and Undo history alive.
  const host = useMemo(() => route.kind === 'local-editor' ? linkedDrawingHost(catalog,route.projectId,()=>modeRef.current,(text,error)=>report({text,error}))
    : route.kind === 'editor' ? new AsaLabCadProjectHost({ projectId: route.projectId }) : undefined,
  [projectId]);
  const editor = <EditorModeContext.Provider value={mode}>
      <Suspense fallback={<div className="cad-startup" role="status">Загрузка редактора…</div>}>
        <Editor projectHost={host} autoOpen={!!host}
          projectKey={route.kind === 'local-editor' ? localCadProjectRecoveryKey(route.projectId)
            : projectId ? `asa-cad:${projectId}` : undefined} />
      </Suspense>
    </EditorModeContext.Provider>;
  return <div className="asa-editor-root" data-mode={mode}>
    {route.kind==='local-editor'
      ? <PartAssociation id={route.projectId} catalog={catalog} message={message} dismiss={()=>report(undefined)}>{editor}</PartAssociation>
      : editor}
  </div>;
}

function Unavailable(props: { title: string; detail?: string; onHome(): void }) {
  return <main className="cad-startup"><h1>{props.title}</h1>{props.detail && <p>{props.detail}</p>}
    <button type="button" onClick={props.onHome}>На главную</button></main>;
}

class EditorBoundary extends React.Component<React.PropsWithChildren<{ onHome(): void }>, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(error: Error) { return { error: error.message }; }
  render() { return this.state.error
    ? <Unavailable title="Проект не удалось открыть" detail={this.state.error} onHome={this.props.onHome} /> : this.props.children; }
}
