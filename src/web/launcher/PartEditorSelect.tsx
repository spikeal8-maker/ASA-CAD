import { useContext } from 'react';
import { CAD_MODES } from '../../browser/editorModes';
import { parseCadClientRoute } from '../../browser/routes';
import { CadNavigationContext } from './CadNavigation';
import './part-editor-select.css';

/** Only the local part changes presentation. The project key and owner stay mounted. */
export function PartEditorSelect() {
  const navigation = useContext(CadNavigationContext);
  if (!navigation) return null;
  const route = parseCadClientRoute(navigation.pathname);
  if (route.kind !== 'local-editor') return null;
  const modes = CAD_MODES.filter(mode => mode.available && mode.launch.kind === 'local');
  return <select className="part-editor-select" aria-label="Редактор детали" title="Сменить редактор детали"
    value={route.mode} onChange={event => {
      const launch = modes.find(mode => mode.id === event.target.value)?.launch;
      if (launch?.kind === 'local') void navigation.go(launch.projectPath(route.projectId));
    }}>
    {modes.map(mode => <option key={mode.id} value={mode.id}>{mode.title}</option>)}
  </select>;
}
