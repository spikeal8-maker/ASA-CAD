import { useCallback, useContext, useState } from 'react';
import { LabMode } from './launcher/LabProject';
import { reportCadFailure } from '../browser/LabDiagnostics';
import { modelSaved } from '../browser/ModelChanges';
import { PendingRecoveryError, type CadRecoveryRecord } from '../host/CadRecoveryStore';
import { LocalRecoveryDialog } from './LocalRecoveryDialog';
import { HostedRecoveryDialog } from './HostedRecoveryDialog';
import { hostedConflict, type HostedConflict } from '../host/HostedDraftAccess';
import { AsaLabCadRevisionConflictError, CadHostHttpError, CadHostNetworkError } from '../host/AsaLabCadProjectHost';
import type { CadDocumentKind } from '../contracts/document';
import type { CadEditorPersistence } from '../host/CadEditorPersistence';

export interface CadPersistenceCommandOptions {
  persistence: CadEditorPersistence;
  remoteHost: boolean;
  setNotice(message: string): void;
  onOpened(kind: CadDocumentKind): void;
}

export function useCadPersistenceCommands(options: CadPersistenceCommandOptions) {
  const lab = useContext(LabMode);
  const setProjectTitle = lab?.setTitle, loaded = lab?.loaded;
  const [requiresExplicitSave, setRequiresExplicitSave] = useState(false);
  const [retryAt, setRetryAt] = useState<number>();
  const [pending, setPending] = useState<CadRecoveryRecord | null>(null);
  const [conflict, setConflict] = useState<HostedConflict | null>(null);
  const save = useCallback(async (automatic = false): Promise<boolean> => {
    setRetryAt(undefined);
    try {
      const {revision}=await options.persistence.save();
      if(lab){
        if(!lab.saved.forDrawing)lab.saved.editor=lab.mode;
        modelSaved(lab.projectId,revision);
      }
      setRequiresExplicitSave(false);
      options.setNotice(options.remoteHost ? 'Сохранено' : 'Сохранено локально');
      return true;
    } catch (error) {
      if (options.persistence.hosted) reportCadFailure(automatic ? 'autosave' : 'save');
      // A transient rejection keeps the recovery record and its mutation ID.
      // Conflicts, access changes and invalid data require user intervention.
      if (options.persistence.hosted && (error instanceof CadHostNetworkError ||
          (error instanceof CadHostHttpError && [408, 429, 502, 503, 504].includes(error.status)))) {
        if (requiresExplicitSave) {
          options.setNotice('Обновление формата не подтверждено. Оставьте вкладку открытой и повторите сохранение вручную.');
          return false;
        }
        setRetryAt(error instanceof CadHostHttpError ? error.retryAt ?? 0 : 0);
        options.setNotice('Изменения пока не сохранены на сервере. Оставьте вкладку открытой для повторной попытки.');
        return false;
      }
      if (options.persistence.hosted && (error instanceof PendingRecoveryError || error instanceof AsaLabCadRevisionConflictError)) {
        const found = await options.persistence.inspectConflict().catch(() => null);
        setConflict(found);
        options.setNotice(found ? 'Сохранение остановлено. Проверьте неподтверждённый черновик.'
          : 'Есть неподтверждённый черновик. Проверьте подключение и исходную вкладку.');
        return false;
      } else if (error instanceof PendingRecoveryError) {
        setPending(await options.persistence.localDraft().catch(() => null));
      }
      options.setNotice(error instanceof Error ? error.message : String(error));
      return false;
    }
  }, [options.persistence, options.remoteHost, options.setNotice, requiresExplicitSave,lab?.projectId,lab?.saved,lab?.mode]);

  const open = useCallback(async (): Promise<boolean> => {
    try {
      if (!(await options.persistence.hasPersistedDocument())) {
        options.setNotice('Нет локально сохраненного документа');
        return false;
      }
      options.setNotice('Открытие документа…');
      const result = await options.persistence.open();
      setRetryAt(undefined);
      setRequiresExplicitSave(!!result.requiresExplicitSave);
      loaded?.(result.document);
      setProjectTitle?.(result.projectTitle ?? result.document.title);
      setConflict(options.persistence.hosted ? hostedConflict(result, result.recovery) : null);
      setPending(options.persistence.canCopyLocalDraft ? result.recovery : null);
      options.onOpened(result.document.kind);
      options.setNotice(result.requiresExplicitSave ? 'Старая версия открыта. Нажмите «Сохранить», чтобы обновить формат.'
        : options.remoteHost ? 'Документ открыт' : 'Локальный документ открыт');
      return true;
    } catch (error) {
      if (options.persistence.hosted) reportCadFailure('startup');
      options.setNotice(error instanceof Error ? error.message : String(error));
      return false;
    }
  }, [options.onOpened, options.persistence, options.remoteHost, options.setNotice, setProjectTitle, loaded]);

  const dialog = conflict ? <HostedRecoveryDialog conflict={conflict} key={conflict.record.pendingMutationId}
    reopen={options.persistence.canReopen(conflict)} close={() => setConflict(null)}
    check={async confirmed => {
      await options.persistence.checkConflict(conflict, confirmed);
      if (!confirmed) return;
      const reopen = options.persistence.canReopen(conflict);
      // Keep the modal over the editor throughout replacement, including a slow GET.
      if (reopen && await open()) return;
      setConflict(null);
      if (!reopen) options.setNotice(options.persistence.getRevision() === conflict.remote.revision
        ? 'Теперь можно сохранить открытый проект.' : 'Есть новые изменения. Откройте актуальную версию ASA Lab перед сохранением.');
    }} /> : pending && <LocalRecoveryDialog record={pending} close={() => setPending(null)}
    keep={async () => {
      const { copied, next } = await options.persistence.keepLocalCopy(pending);
      setPending(next);
      if (next) return copied
        ? 'Копия создана. В другой вкладке появился новый вариант. Можно сохранить и его.'
        : 'Черновик изменился в другой вкладке. Сейчас показан новый вариант.';
      options.setNotice(copied ? 'Копия добавлена в список проектов. Теперь можно сохранить открытый проект.'
        : 'В другой вкладке уже обработали этот черновик.');
    }} />;
  const onNewerEdits = useCallback(() => {
    options.setNotice('Предыдущая версия сохранена. Есть новые несохранённые изменения.');
  }, [options.setNotice]);
  return { save, open, dialog, onNewerEdits, requiresExplicitSave, retryAt,
    awaitingConfirmation: options.persistence.awaitingConfirmation };
}
