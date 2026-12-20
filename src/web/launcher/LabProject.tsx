import { createContext, useState, type ReactNode } from 'react';
import { labEntry, labReturnPath } from '../../browser/asaLabLaunch';
import type { CadEditorMode } from '../../browser/editorModes';
import { cameraMemory, LabCamera } from './TabMemory';
import { LabBrand } from './LabBrand';
import { EditorChooser } from './EditorChooser';

export const LabMode = createContext<{mode: CadEditorMode; select(mode: CadEditorMode): void} | null>(null);

/** Before selection there is no active document, host connection or geometry worker. */
export function LabProject({children}: {children: ReactNode}) {
  const [camera] = useState(cameraMemory);
  const [entry, setEntry] = useState(() => labEntry(window.location.search));
  function select(next: CadEditorMode) {
    const url = new URL(window.location.href);
    url.searchParams.set('editor', next);
    window.history.replaceState(window.history.state, '', url);
    setEntry(next);
  }
  if (entry !== 'choose') return <LabMode.Provider value={{ mode: entry, select }}>
    <LabCamera.Provider value={camera}>{children}</LabCamera.Provider>
  </LabMode.Provider>;
  const back = labReturnPath(window.location.search);
  return <div className="lab-entry">
    <header><a href={back} aria-label={back === '/#/projects' ? 'Проекты ASA Lab' : 'На главную ASA Lab'}><LabBrand/></a></header>
    <EditorChooser choose={select} cancel={()=>window.location.assign(back)}/>
  </div>;
}
