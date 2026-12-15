import { useMemo } from 'react';
import type { CadProjectHost } from '../contracts/application';
import type { CadDocument } from '../contracts/document';
import type { CadClientRoute } from '../browser/routes';
import { CadEditorPersistence, type CadPersistenceApplication } from '../host/CadEditorPersistence';
import { CadProjectSession } from '../host/CadProjectSession';
import { HostedDraftAccess } from '../host/HostedDraftAccess';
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
  application: CadPersistenceApplication,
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
    hosted: hosted ? new HostedDraftAccess() : undefined,
    copyLocalDraft: local ? document => {
      const title = document.title.slice(0, 98) + ' (восстановлено)';
      new LocalCadProjects().importDocument({ ...document, title }, 'kompas');
    } : undefined,
  }), [host, projectKey, recovery, local, hosted]);

  return useMemo(
    () => new CadEditorPersistence(application, session, standaloneHost ?? undefined),
    [application, session, standaloneHost],
  );
}
