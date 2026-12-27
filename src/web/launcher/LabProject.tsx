import { useCallback, useRef, useState, type ReactNode } from 'react';
import { labDocumentMode } from '../../browser/asaLabLaunch';
import type { CadEditorMode } from '../../browser/editorModes';
import type { CadDocument } from '../../contracts/document';
import { HostedDraftAccess } from '../../host/HostedDraftAccess';
import { cameraMemory, LabCamera } from './TabMemory';

import { captureDocumentCard } from '../viewport/DocumentCard';
import { LabMode } from './LabMode';
export { LabMode };

/** Resolve the editor from the authorized GET before EditorStartup reveals the workspace. */
export function LabProject({children, projectId}: {children: ReactNode; projectId:string}) {
  const [camera] = useState(cameraMemory);
  const [access] = useState(() => new HostedDraftAccess());
  const prepare = useRef<(()=>Promise<boolean>)|null>(null);
  const [saved]=useState<{read?:()=>number|null;editor?:CadEditorMode;forDrawing?:boolean}>({});
  const [title, setTitle] = useState<string>();
  const [mode, setMode] = useState<CadEditorMode>('kompas');
  const select = useCallback((next: CadEditorMode) => {
    const url = new URL(window.location.href);
    url.searchParams.set('editor', next);
    window.history.replaceState(window.history.state, '', url);
    setMode(next);
  },[]);
  const loaded = useCallback((doc:CadDocument) => {
    saved.editor=labDocumentMode('',doc);
    select(labDocumentMode(window.location.search,doc));
  },[select,saved]);
  const verify = useCallback(() => access.verify('asa-cad:' + projectId),[access,projectId]);
  return <LabMode.Provider value={{ projectId, mode, select, title, setTitle, access, verify, loaded, prepare, saved, renderPreview:captureDocumentCard }}>
    <LabCamera.Provider value={camera}>{children}</LabCamera.Provider>
  </LabMode.Provider>;
}
