import { SupportFit } from './useKompasSupportView';
import { isPointTool } from '../../contracts/sketchChanges';
import { fusionMeasurePanel } from '../fusion/FusionMeasureState';
import { PressPullCompact } from '../fusion/PressPullPanel';
import { KompasFullFillet } from '../FullFilletPanel';
import { KompasChamfer } from './KompasChamfer';
import './kompas-solids.css';
import { KompasSketchTools } from './KompasSketchTools';
import { FusionRevolvePanel } from '../fusion/FusionRevolvePanel';
import { useShellScene } from '../fusion/useFusionShellScene';
import { dimensionLabel } from '../SketchDimensionPresentation';
import React from 'react';
import type { CadPlaneName } from '../../contracts/commands';
import type { CadShellMainProps } from '../CadShellMain';
import { CoincidentPartStage } from '../CoincidentPartModelStage';
import { DocumentTree, type DocumentTreeProps } from '../DocumentTree';
import { ParameterPanel, type ParameterPanelProps } from '../ParameterPanel';
import { KompasParameters } from './KompasParameters';
import { KompasDialogs } from './KompasDialogs';
import { KIcon } from './KompasIcon';
import { setPlaneHoverEnabled } from '../viewport/planeHoverGate';
import { redrawReferences, setReferenceContext } from '../viewport/referenceVisibility';
import { KompasHole } from './KompasHole';
import { useKompasHole } from './useKompasHole';
import { closeKompasHole } from './useHoleRollback';
import { KompasMeasure } from './KompasMeasure';
import { KompasInspection } from './KompasInspection';
import { KompasLegend } from './KompasLegend';
import { KompasQuickAccess } from './KompasQuickAccess';
import { clearPartSketchSelection } from '../PartSketchSelection';
import { editSketchItem, selectionMenu } from './kompasSelectionMenu';
import { KompasTree } from './KompasTree';
import { kompasMenus } from './kompasMenus';
import type { KompasPanelTab, KompasViewName } from './kompasMenuTypes';
import { kompasShell, useKompasShell } from './kompasShellStore';
import { useKompasDesktop } from './useKompasDesktop';

const VIEW_LABELS: Record<KompasViewName, string> = {
  front: 'Спереди', back: 'Сзади', top: 'Сверху', bottom: 'Снизу', left: 'Слева', right: 'Справа', iso: 'Изометрия', dim: 'Диметрия',
};
/** «Нормально к...»: the view that looks along the plane normal. */
const NORMAL_VIEW: Record<CadPlaneName, KompasViewName> = { XY: 'top', XZ: 'front', YZ: 'right' };
const RAIL: ReadonlyArray<readonly [KompasPanelTab, string, string]> = [
  ['tree', 'Дерево', 'tree'], ['params', 'Параметры', 'params'], ['vars', 'Переменные', 'fx'], ['libs', 'Библиотеки', 'libs'],
];

/** Props of a slot element, when the slot is the expected product component. */
function slotProps<P>(node: React.ReactNode, type: React.ComponentType<P>): P | null {
  return React.isValidElement<P>(node) && node.type === type ? node.props : null;
}

/**
 * Body of the KOMPAS shell: management rail, panel (tree / parameters / variables /
 * libraries), splitter and the graphics area with the quick-access toolbar.
 * The scene, tree data and parameters stay the product's own components and state.
 */
export function KompasMain(props: CadShellMainProps) {
  const shell = useKompasShell();
  const desktop = useKompasDesktop();
  const tree = slotProps<DocumentTreeProps>(props.treeContent, DocumentTree);
  const stage = slotProps<React.ComponentProps<typeof CoincidentPartStage>>(props.modelContent, CoincidentPartStage);
  const sketchMode = stage?.activeWorkspace === 'sketch' && Boolean(stage.activeSketch);
  const support = stage?.activeSketch?.support;
  // A loaded solid needs the whole phone stage. Respect subsequent manual panel toggles.
  const seen = React.useRef<string | undefined>(undefined);
  const loaded = stage?.document;
  const part = loaded?.kind==='part' ? loaded : null;
  const {modelContent, shellPanel} = useShellScene(part, props, sketchMode);
  React.useLayoutEffect(() => {
    if (desktop) { seen.current = undefined; return; }
    if (!loaded || seen.current === loaded.documentId) return;
    seen.current = loaded.documentId;
    if (loaded.bodies.length && !props.activeCommand) props.setActivePanel('closed');
  }, [desktop, loaded, props.activeCommand, props.setActivePanel]);
  React.useLayoutEffect(() => {
    if (tree?.selectedBodyId || tree?.selectedPlane) clearPartSketchSelection(loaded);
  }, [tree?.selectedBodyId, tree?.selectedPlane, loaded?.documentId]);
  const sketchPlane: CadPlaneName | null = support === 'XY' || support === 'XZ' || support === 'YZ' ? support as CadPlaneName : null;
  const [extraTab, setExtraTab] = React.useState<'vars' | 'libs' | null>(null);
  const open = props.activePanel !== 'closed';
  const tab: KompasPanelTab | 'tools' = props.activePanel === 'tools' ? 'tools' : extraTab ?? (props.activePanel === 'parameters' ? 'params' : 'tree');

  React.useEffect(() => { setExtraTab(null); }, [props.activePanel]);
  const params = slotProps<ParameterPanelProps>(props.parametersContent, ParameterPanel);
  const hole = useKompasHole(props, loaded, params, stage, tree?.activeSketchId);
  const wizard = hole && params && <KompasHole state={hole} panel={params} close={() => {
    closeKompasHole();
    props.setActivePanel(desktop ? 'tree' : 'closed');
  }} />;
  const full = props.activeCommand==='part.fullFillet' && params;
  const blend = (props.activeCommand==='part.chamfer' || props.activeCommand==='part.fillet') && params;
  const picking = !hole && props.activeCommand === 'part.sketch.create';
  const solid = stage?.renderModel?.meshes.some(mesh => mesh.indices.length >= 3) ?? false;
  React.useLayoutEffect(() => {
    setPlaneHoverEnabled(picking);
    setReferenceContext(loaded?.documentId, solid, picking);
  }, [loaded?.documentId, solid, picking]);
  React.useLayoutEffect(() => () => setPlaneHoverEnabled(false), []);
  React.useEffect(() => {
    if (desktop && props.activePanel === 'tools') props.setActivePanel('tree');
  }, [desktop, props.activePanel, props.setActivePanel]);
  const inspecting = React.useSyncExternalStore(fusionMeasurePanel.subscribe, fusionMeasurePanel.isOpen);
  const measuring = inspecting || props.activeCommand?.startsWith('part.measure');
  // Apply before paint: a transient closed panel must not race a user click.
  // Explicit panel toggles remain available while the same command continues.
  React.useLayoutEffect(() => {
    if (hole) { props.setActivePanel(desktop ? 'parameters' : 'closed'); return; }
    if (measuring) { if (!desktop) props.setActivePanel('closed'); return; }
    if (!props.activeCommand) return;
    if (!desktop && (props.activeCommand==='part.chamfer' || props.activeCommand==='part.fillet' || props.activeCommand==='part.fullFillet' || props.activeCommand==='part.offsetFace')) { props.setActivePanel('closed'); return; }
    if (desktop) props.setActivePanel('parameters');
    else if (/^sketch\.(line|rectangle|circle|arc)$/.test(props.activeCommand)) props.setActivePanel('closed');
  }, [desktop, props.activeCommand, props.setActivePanel, measuring, hole?.stage]);
  React.useLayoutEffect(() => {
    kompasShell.set({ panelOpen: open, activeCommand: props.activeCommand ?? null, sketchMode });
  }, [open, props.activeCommand, sketchMode]);

  const showTab = React.useCallback((next: KompasPanelTab) => {
    if (next === 'vars' || next === 'libs') {
      if (!open) props.setActivePanel('tree');
      setExtraTab(next);
    } else {
      setExtraTab(null);
      props.setActivePanel(next === 'params' ? 'parameters' : 'tree');
    }
  }, [open, props.setActivePanel]);

  React.useEffect(() => {
    const request = shell.panelRequest;
    if (!request) return;
    if (request.tab === 'toggle') props.setActivePanel(open ? 'closed' : 'tree');
    else showTab(request.tab);
  }, [shell.panelRequest?.seq]);

  const view = (name: KompasViewName) => {
    props.requestView(VIEW_LABELS[name]);
  };
  const supportFit = React.useRef<(() => void) | null>(null);
  const fit = () => supportFit.current ? supportFit.current() : props.requestView('Показать всё');
  const normal = () => {
    if (supportFit.current) return supportFit.current();
    const plane = sketchMode ? sketchPlane : tree?.selectedPlane ?? null;
    if (plane) view(NORMAL_VIEW[plane]);
    else kompasShell.toast('Выберите плоскость или эскиз — вид встанет нормально к нему');
  };
  kompasShell.hooks.normal = normal;
  kompasShell.hooks.requestView = props.requestView;
  kompasShell.hooks.selection = () => selectionMenu(tree, !!props.activeCommand, sketchMode && !hole ? props.cancelCommand : undefined);
  kompasShell.hooks.editSketch = () => editSketchItem(tree, !!props.activeCommand);

  const lists = kompasMenus({
    canUndo: false, canRedo: false, panelsOpen: open,
    fit,
    requestView: props.requestView,
    view, normal,
    refreshView: redrawReferences,
    togglePanels: () => props.setActivePanel(open ? 'closed' : 'tree'),
    showTab,
    openSettings: () => kompasShell.set({ dialog: 'settings' }),
    openAbout: () => kompasShell.set({ dialog: 'about' }),
    openDocInfo: () => kompasShell.set({ dialog: 'docinfo' }),
  });

  return (
    <main className={`k-ui k-content${open ? '' : ' k-collapsed'}`} data-panel-tab={open ? tab : ''}>
      <nav className="k-management-rail" role="tablist" aria-label="Панели управления">
        {RAIL.map(([key, label, icon]) => (
          <button
            key={key}
            type="button"
            className="k-rail-tab"
            role="tab"
            aria-selected={open && tab === key}
            data-tip={label}
            aria-label={label}
            onClick={() => (open && tab === key ? props.setActivePanel('closed') : showTab(key))}
          ><KIcon name={icon} size={16} /></button>
        ))}
      </nav>
      <aside className="k-management-panel">
        {tab === 'tree' && (tree ? <KompasTree {...tree} /> : props.treeContent)}
        {tab === 'params' && (wizard || (full && <KompasFullFillet panel={full}/>) || (blend && <KompasChamfer panel={blend} />) || <KompasParameters panel={params} legacy={props.parametersContent} />)}
        {tab === 'tools' && <div className="k-mobile-tools-panel">{props.toolsContent}</div>}
        {tab === 'vars' && (
          <>
            <div className="k-panel-head"><span>Переменные</span><span /></div>
            {tree?.document.kind==='part' && tree.document.dimensions.length ?
              <table className="k-var-table">
                <thead><tr><th>Эскиз</th><th>Размер</th><th>Значение</th></tr></thead>
                <tbody>{tree.document.sketches.map(sketch=>{
                  const part=tree.document;
                  return part.kind==='part' && part.dimensions.filter(d=>sketch.dimensionIds.includes(d.id)).map(d=>{
                    const name=dimensionLabel(d.name,d.type);
                    const unit=d.type==='angular'?'°':part.units==='mm'?'мм':part.units;
                    return <tr key={d.id}><td>{sketch.name}</td><td>{name}</td><td>
                      <button type="button" disabled={!!props.activeCommand} data-variable-id={d.id}
                        aria-label={sketch.name+' · '+name} onClick={()=>tree.onEditDimension(d.id)}>
                        {d.value} {unit}
                      </button>
                    </td></tr>;
                  });
                })}</tbody>
              </table> : <div className="k-muted-note">Задайте размеры в эскизе.</div>}
          </>
        )}
        {tab === 'libs' && (
          <>
            <div className="k-panel-head"><span>Библиотеки</span><span /></div>
            <div className="k-muted-note">Менеджера библиотек в ASA-CAD пока нет.</div>
          </>
        )}
      </aside>
      <div className="k-splitter" />
      <section className="k-work-area" aria-label="Графическая область">
        <div className="k-model-stage"><SupportFit.Provider value={supportFit}>{modelContent}</SupportFit.Provider></div>
        <KompasQuickAccess
          sketch={sketchMode}
          lists={lists}
          view={view}
          fit={fit}
          normal={normal}
          commandActive={Boolean(props.activeCommand) && !measuring && !hole && !isPointTool(props.activeCommand ?? null)}
          commit={() => { void props.commitActiveCommand(); }}
          cancel={props.cancelCommand}
        />
        {sketchMode && (
          <button type="button" className="k-sketch-exit" title="Выйти из эскиза" aria-label="Выйти из эскиза" data-command-id="sketch.finish"
            onClick={() => kompasShell.run('sketch.finish', 'Выйти из эскиза')}><KIcon name="ts_sketch" size={34} /></button>
        )}
        <KompasLegend />
        {sketchMode && loaded && stage?.activeSketch && <KompasSketchTools doc={loaded} sketch={stage.activeSketch}
          selected={props.selectedSketchEntityId ?? null} command={props.activeCommand ?? null} />}
        {!desktop && !open && params?.activeCommand==='part.offsetFace' && <PressPullCompact p={params}/>}
        {!desktop && !open && full && <KompasFullFillet panel={full} compact/>}
        {!desktop && !open && blend && <KompasChamfer panel={blend} compact/>}
        {shellPanel}
        <FusionRevolvePanel document={part} activeSketch={part?.sketches.find(s=>s.id===tree?.activeSketchId)??null}
          activeCommand={props.activeCommand} workspace={sketchMode?'sketch':'solid'}/>
        {!desktop && tab !== 'params' && wizard}
        {loaded && <KompasMeasure doc={loaded} />}
        {stage && tree && <KompasInspection stage={stage} solved={params?.solvedProfile} edit={tree.onEditDimension}/>}
      </section>
      {tree && <KompasDialogs document={tree.document} />}
    </main>
  );
}
