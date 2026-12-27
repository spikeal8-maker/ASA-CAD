import { useMemo, useContext, useLayoutEffect, useRef } from 'react';
import { LabMode } from './launcher/LabMode';
import { LocalEditorContext } from './launcher/LocalEditorContext';
import type { CadApplicationImpl } from '../application/CadApplicationImpl';
import type { CadProjectHost } from '../contracts/application';
import type { CadDocument } from '../contracts/document';
import type { CadClientRoute } from '../browser/routes';
import { CadEditorPersistence, type CadPersistenceApplication } from '../host/CadEditorPersistence';
import { CadProjectSession } from '../host/CadProjectSession';
import { HostedDraftAccess } from '../host/HostedDraftAccess';
import { captureProjectCard } from './viewport/ProjectCard';
import {
  IndexedDbCadRecoveryStore,
  MemoryCadRecoveryStore,
  type CadRecoveryStore,
} from '../host/CadRecoveryStore';
import { LocalStorageCadProjectHost } from '../host/LocalStorageCadProjectHost';
import { LocalCadProjects } from '../host/LocalCadProjects';

export interface CadProjectPersistenceOverrides {
  projectHost?: CadProjectHost;
  recoveryStore?: CadRecoveryStore;
  projectKey?: string;
  autoOpen?: boolean;
}

export function useCadProjectPersistence(
  application: CadApplicationImpl,
  initialDocument: CadDocument,
  route: CadClientRoute,
  overrides: CadProjectPersistenceOverrides,
): CadEditorPersistence {
  const standaloneHost = useMemo(
    () => overrides.projectHost ? null : new LocalStorageCadProjectHost({ initialDocument }),
    [initialDocument, overrides.projectHost],
  );
  const host = overrides.projectHost ?? standaloneHost!;
  const hosted = route.kind === 'editor' && !!overrides.projectHost;
  const lab = useContext(LabMode), access = lab?.access, renderPreview = lab?.renderPreview;
  const mode = useRef(lab?.mode);
  const saved=lab?.saved;
  mode.current = lab?.mode;
  const recovery = useMemo<CadRecoveryStore>(
    () => overrides.recoveryStore ?? (
      typeof globalThis.indexedDB !== 'undefined'
        ? new IndexedDbCadRecoveryStore(globalThis.indexedDB, hosted ? 'asa-cad-hosted-recovery' : undefined)
        : new MemoryCadRecoveryStore()
    ),
    [overrides.recoveryStore, hosted],
  );
  const projectKey = overrides.projectKey ?? (
    route.kind === 'editor'
      ? `asa-cad:${route.projectId}`
      : route.kind === 'dev-part'
        ? `asa-cad:dev:${route.fixture}`
        : 'asa-cad:standalone'
  );
  const local = route.kind === 'local-editor' || (route.kind === 'standalone' && !overrides.projectHost);
  const session = useMemo(() => new CadProjectSession({
    projectKey, host, recovery,
    hosted: hosted ? access ?? new HostedDraftAccess() : undefined,
    editor: hosted && access ? () => saved?.forDrawing&&saved.editor?saved.editor:mode.current! : undefined,
    capturePreview: hosted ? captureProjectCard : undefined,
    renderPreview: hosted ? renderPreview : undefined,
    copyLocalDraft: local ? document => {
      const title = document.title.slice(0, 98) + ' (восстановлено)';
      new LocalCadProjects().importDocument({ ...document, title }, 'kompas');
    } : undefined,
  }), [host, projectKey, recovery, local, hosted, access, renderPreview,saved]);
  useLayoutEffect(()=>{
    if(!saved)return;
    saved.read=()=>session.getRevision();
    return ()=>{delete saved.read;};
  },[saved,session]);

  const tab = useContext(LocalEditorContext)?.session;
  const id = tab?.active, memory = tab?.memory, camera = tab?.camera;
  useLayoutEffect(() => () => {
    const revision = session.getRevision();
    if (id && memory && camera && revision !== null)
      memory.leave(id, revision, application, camera.cameraStateRef.current);
  }, [application, session, id, memory, camera]);

  return useMemo(() => {
    const owner: CadPersistenceApplication = !id || !memory || !camera ? application : {
      getDocument: () => application.getDocument(),
      replaceDocument: document => {
        const frame = memory.take(id, session.getRevision(), document);
        if (frame?.pose) {
          // A different document may now own Fusion's transient navigation state.
          camera.cameraStateRef.current = {...frame.pose, fromFusion:false};
          camera.cameraTouchedRef.current = true;
          camera.appliedViewSequenceRef.current = 0;
        }
        return application.replaceDocument(document, frame?.history);
      },
    };
    return new CadEditorPersistence(owner, session, standaloneHost ?? undefined);
  }, [application, session, standaloneHost, id, memory, camera]);
}
