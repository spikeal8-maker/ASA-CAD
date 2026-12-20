import { useContext } from 'react';
import { CAD_MODES } from '../../browser/editorModes';
import { parseCadClientRoute } from '../../browser/routes';
import { CadNavigationContext } from './CadNavigation';
import { PartSheetAction } from './usePartSheet';
import './part-editor-select.css';


/** Presentation only. Keep the project host, kernel and undo stack mounted. */
export function PartEditorSelect({kind='part'}:{kind?:'part'|'drawing'|'fragment'}={}) {
  const action = useContext(PartSheetAction);
  const navigation = useContext(CadNavigationContext);
  if (!navigation) return null;
  const route = parseCadClientRoute(navigation.pathname);
  if (route.kind !== 'local-editor') return null;
  const label = 'Редактор ' + ({part:'детали', drawing:'чертежа', fragment:'фрагмента'})[kind];
  const modes = CAD_MODES.filter(mode => mode.available && mode.launch.kind === 'local' &&
    (kind === 'part' || mode.id !== 'vassalite'));
  return <>
    {kind==='part' && action?.enabled &&
      <button type="button" className="make-part-sheet" data-command-id={action.id} title={action.label} aria-label={action.label} onClick={()=>void action.execute()}>
        <svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.5" fill="none" aria-hidden="true">
          <rect x="2" y="3.5" width="20" height="17" rx="1.5"/><path d="M5 7h7v5H5zM5 15h7v3H5zM15 17h7"/>
          <circle cx="17.5" cy="9.5" r="2.5"/>
        </svg>
      </button>
    }
    <select className="part-editor-select" aria-label={label} title={label}
    value={route.mode} onChange={event => {
      const launch = modes.find(mode => mode.id === event.target.value)?.launch;
      if (launch?.kind === 'local') void navigation.go(launch.projectPath(route.projectId));
    }}>
    {modes.map(mode => <option key={mode.id} value={mode.id}>{mode.title}</option>)}
  </select></>;
}
