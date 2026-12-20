import {meshAction,type MeshSource} from '../fusion/FusionMeshExport';
import {MeshExportDialog} from '../fusion/MeshExportDialog';
import React from 'react';
import { registerSketchWorkspaceExit } from '../fusion/sketchView';
import { closeKompasHole, holeRestriction, undoPendingHole } from './useHoleRollback';
import { bindActions } from '../fusion/liveActions';
import { LocalEditorContext } from '../launcher/LocalEditorContext';
import { useCadGoHome } from '../launcher/CadNavigation';
import { M } from './kompasMenuTypes';
import { redrawReferences } from '../viewport/referenceVisibility';
import type { CadUiAction } from '../CadUiAction';
import type { CadShellTopProps } from '../CadShellTop';
import { KompasDocumentTabs } from './KompasDocumentTabs';
import { KompasMenuBar, focusKompasPop } from './KompasMenuBar';
import { KompasPopups } from './KompasPopups';
import { KompasRibbon } from './KompasRibbon';
import { KompasTooltip } from './KompasTooltip';
import { kompasMenus, KOMPAS_PART_MENU, KOMPAS_SKETCH_MENU } from './kompasMenus';
import type { KompasViewName } from './kompasMenuTypes';
import type { KompasToolsetId } from './kompasToolsets';
import { useKompasDesktop } from './useKompasDesktop';
import { KOMPAS_STATUS_TEXT, kompasShell, useKompasShell, type KompasCommandResolver, type KompasCommandStatus } from './kompasShellStore';

const VIEW_ACTIONS: Record<KompasViewName, string> = {
  front: 'view.front', back: 'view.back', top: 'view.top', bottom: 'view.bottom', left: 'view.left', right: 'view.right', iso: 'view.iso', dim: 'view.dim',
};

function lookup(getAction: (id: string) => CadUiAction, id: string | null): CadUiAction | null {
  if (!id) return null;
  try { return getAction(id); } catch { return null; }
}

/**
 * Top of the KOMPAS shell (frozen reference #170): main menu, document strip and
 * instrument area. Every button resolves to the product typed action with the
 * same registry id; commands that ASA-CAD does not have yet explain their status.
 */
export function KompasTop(props: CadShellTopProps) {
  const [output,exportFile] = React.useState<MeshSource|null>(null);
  const closeExport = React.useCallback(()=>exportFile(null),[]);
  const getAction = React.useCallback((id:string)=>id==='system.export'
    ? meshAction(props.activeWorkspace==='sketch',exportFile,id)
    : props.getAction(id),[props.activeWorkspace,props.getAction]);
  React.useLayoutEffect(() => bindActions(getAction), [getAction]);
  React.useLayoutEffect(() => {
    const release = registerSketchWorkspaceExit(() => props.setActiveWorkspace('solid'));
    // ASA 3D keeps the CAD session alive but unmounts the KOMPAS toolbar
    // before the wizard. Cancel its temporary sketch while exit is still bound.
    return () => { closeKompasHole(); release(); };
  }, [props.setActiveWorkspace]);
  const shell = useKompasShell();
  const desktop = useKompasDesktop();
  const sketchMode = shell.sketchMode;
  const toolset = shell.toolset;
  // Browsing a ribbon is presentation only. Follow actual sketch entry/exit,
  // without turning Create Sketch's plane-selection workspace into an open sketch.
  React.useEffect(() => {
    if (sketchMode) kompasShell.set({ toolset: 'sketch' });
    else if (props.activeWorkspace !== 'sketch') {
      kompasShell.set({ toolset: props.activeWorkspace === 'surfaces' ? 'surfaces' : 'solid' });
    }
  }, [sketchMode, props.activeWorkspace]);

  const resolver = React.useMemo<KompasCommandResolver>(() => ({
    status(id) {
      const action = lookup(getAction, id);
      if (!action) return 'none';
      return (action.status === 'experimental' ? 'implemented' : action.status) as KompasCommandStatus;
    },
    unavailable(id) {
      const reason = holeRestriction(id);
      if (reason) return reason;
      const action = lookup(getAction, id);
      return action && !action.enabled ? action.disabledReason ?? 'Команда сейчас недоступна' : undefined;
    },
    run(id, label) {
      if (undoPendingHole(id)) return;
      const reason = holeRestriction(id);
      if (reason) { kompasShell.toast(reason); return; }
      const target = id === 'part.sketch.create' && sketchMode ? 'sketch.finish' : id;
      const action = lookup(getAction, target);
      if (!action) { kompasShell.toast(`«${label}»: ${KOMPAS_STATUS_TEXT.none}`); return; }
      if (!action.enabled) { kompasShell.toast(`«${label}»: ${action.disabledReason ?? KOMPAS_STATUS_TEXT[resolver.status(target)]}`); return; }
      const repeatedCommand = desktop && target === kompasShell.get().activeCommand;
      void action.execute();
      if (repeatedCommand) kompasShell.requestPanel('params');
    },
  }), [getAction, sketchMode, desktop]);
  kompasShell.setResolver(resolver);

  const setToolset = React.useCallback((next: KompasToolsetId) => {
    kompasShell.set({ toolset: next });
    if (!sketchMode && next !== 'sketch') props.setActiveWorkspace(next);
  }, [sketchMode, props.setActiveWorkspace]);

  const session = React.useContext(LocalEditorContext)?.session;
  const home = useCadGoHome() ?? undefined;
  const canUndo = lookup(getAction, 'system.undo')?.enabled ?? false;
  const canRedo = lookup(getAction, 'system.redo')?.enabled ?? false;
  const lists = React.useMemo(() => kompasMenus({
    canUndo,
    canRedo,
    get panelsOpen() { return kompasShell.get().panelOpen; },
    fit: () => resolver.run('view.fit', 'Показать все'),
    requestView: label => kompasShell.hooks.requestView?.(label),
    selection: () => kompasShell.hooks.selection?.() ?? [],
    editSketch: () => kompasShell.hooks.editSketch?.() ?? M('Редактировать', { d: true }),
    home,
    closeTab: session ? () => session.close(session.active) : home,
    windows: () => session?.tabs.map(tab => M(tab.title + (tab.dirty ? ' *' : ''), {
      ck: () => session.active === tab.id, a: () => session.focus(tab),
    })) ?? [],
    view: name => resolver.run(VIEW_ACTIONS[name], name),
    normal: () => kompasShell.hooks.normal?.(),
    refreshView: redrawReferences,
    togglePanels: () => kompasShell.requestPanel('toggle'),
    showTab: (tab) => kompasShell.requestPanel(tab),
    openSettings: () => kompasShell.set({ dialog: 'settings' }),
    openAbout: () => kompasShell.set({ dialog: 'about' }),
    openDocInfo: () => kompasShell.set({ dialog: 'docinfo' }),
  }), [canUndo, canRedo, resolver, session, home]);

  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey && (event.key === '/' || event.code === 'Slash')) {
        event.preventDefault();
        document.querySelector<HTMLInputElement>('#k-command-search input')?.focus();
      } else if (event.key === 'F10' && !kompasShell.get().pops.length) {
        event.preventDefault();
        document.querySelector<HTMLElement>('.k-main-menu-items [data-menu="Файл"]')?.click();
        focusKompasPop(0);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  return (
    <>
      <KompasMenuBar names={sketchMode ? KOMPAS_SKETCH_MENU : KOMPAS_PART_MENU} lists={lists} />
      <KompasDocumentTabs kind={props.documentKind} title={props.documentTitle} dirty={props.dirty} sketchMode={sketchMode} />
      <KompasRibbon toolset={toolset} setToolset={setToolset} activeCommand={shell.activeCommand} />
      <KompasPopups />
      <KompasTooltip />
      {output && <MeshExportDialog source={output} close={closeExport}/>}
    </>
  );
}
