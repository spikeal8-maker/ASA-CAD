import { homeLabel, LabBrand } from '../launcher/LabBrand';
import { useContext } from 'react';
import { LocalEditorContext } from '../launcher/LocalEditorContext';
import { ProjectTabs } from '../launcher/ProjectTabs';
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

import { LabAvatar } from '../launcher/LabAvatar';
export function LiveQuickBar({ shell, search, setSearch, invoke }: Props) {
  const goHome = useCadGoHome();
  const local = useContext(LocalEditorContext);
  const cube = <span className="live-document-cube" aria-hidden="true"><svg viewBox="0 0 20 20"><path d="M10 1.5 17.5 5.5v9L10 18.5 2.5 14.5v-9Z" fill="#ee8a25"/><path d="M10 1.5 17.5 5.5 10 9.5 2.5 5.5Z" fill="#f6a343"/><path d="M10 9.5v9l7.5-4v-9Z" fill="#d97614"/></svg></span>;
  return <div className="live-quickbar">
    {goHome
      ? <button type="button" className="live-brand" title={homeLabel()} aria-label={homeLabel()} onClick={goHome}><LabBrand/></button>
      : <span className="live-brand"><LabBrand/></span>}
    <div className="live-quickbuttons">
      {['system.new', 'system.open', 'system.save', 'system.undo', 'system.redo'].map(id => {
        const action = shell.getAction(id);
        return <button key={id} type="button" disabled={!action.enabled} data-command-id={id}
          title={action.label} aria-label={action.label} onClick={() => invoke(id)}>
          <LiveIcon id={id} size={17} />
        </button>;
      })}
    </div>
    <div className="live-document">
      {local ? <ProjectTabs partIcon={cube} create={shell.getAction('system.new').enabled ? () => invoke('system.new') : undefined}/>
        : <>{cube}{shell.documentTitle}{shell.dirty ? ' *' : ''}</>}<LabAvatar/>
    </div>
    {shell.documentKind === 'part' && <PartEditorSelect />}
    <input className="live-search" aria-label="Поиск команд" placeholder="Поиск команд (S)"
      value={search} onChange={event => setSearch(event.target.value)} />
  </div>;
}
