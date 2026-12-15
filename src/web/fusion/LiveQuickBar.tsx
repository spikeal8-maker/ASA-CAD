import type { CadShellTopProps } from '../CadShellTop';
import { useCadGoHome } from '../launcher/CadNavigation';
import { PartEditorSelect } from '../launcher/PartEditorSelect';
import { LiveIcon } from './LiveIcon';

interface Props {
  shell: CadShellTopProps;
  search: string;
  setSearch(value: string): void;
  invoke(id: string): void;
}

export function LiveQuickBar({ shell, search, setSearch, invoke }: Props) {
  const goHome = useCadGoHome();
  return <div className="live-quickbar">
    {goHome
      ? <button type="button" className="live-brand" title="ASA CAD — на главную"
          aria-label="ASA CAD — на главную" onClick={goHome}>ASA CAD</button>
      : <span className="live-brand">ASA CAD</span>}
    <div className="live-quickbuttons">
      {['system.new', 'system.open', 'system.save', 'system.undo', 'system.redo'].map(id => {
        const action = shell.getAction(id);
        return <button key={id} type="button" disabled={!action.enabled} data-command-id={id}
          title={action.label} aria-label={action.label} onClick={() => invoke(id)}>
          <LiveIcon id={id} size={17} />
        </button>;
      })}
    </div>
    <div className="live-document"><span className="live-document-cube">⬢</span>
      {shell.documentTitle}{shell.dirty ? ' *' : ''}
    </div>
    {shell.documentKind === 'part' && <PartEditorSelect />}
    <input className="live-search" aria-label="Поиск команд" placeholder="Поиск команд (S)"
      value={search} onChange={event => setSearch(event.target.value)} />
  </div>;
}
