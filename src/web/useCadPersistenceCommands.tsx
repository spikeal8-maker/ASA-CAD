import { useCallback, useState } from 'react';
import { PendingRecoveryError, type CadRecoveryRecord } from '../host/CadRecoveryStore';
import { LocalRecoveryDialog } from './LocalRecoveryDialog';
import type { CadDocumentKind } from '../contracts/document';
import type { CadEditorPersistence } from '../host/CadEditorPersistence';

export interface CadPersistenceCommandOptions {
  persistence: CadEditorPersistence;
  remoteHost: boolean;
  setNotice(message: string): void;
  onOpened(kind: CadDocumentKind): void;
}

export function useCadPersistenceCommands(options: CadPersistenceCommandOptions) {
  const [pending, setPending] = useState<CadRecoveryRecord | null>(null);
  const save = useCallback(async (): Promise<boolean> => {
    try {
      await options.persistence.save();
      options.setNotice(options.remoteHost ? 'Сохранено' : 'Сохранено локально');
      return true;
    } catch (error) {
      if (error instanceof PendingRecoveryError) {
        setPending(await options.persistence.localDraft().catch(() => null));
      }
      options.setNotice(error instanceof Error ? error.message : String(error));
      return false;
    }
  }, [options.persistence, options.remoteHost, options.setNotice]);

  const open = useCallback(async (): Promise<boolean> => {
    try {
      if (!(await options.persistence.hasPersistedDocument())) {
        options.setNotice('Нет локально сохраненного документа');
        return false;
      }
      options.setNotice('Открытие документа…');
      const result = await options.persistence.open();
      setPending(options.persistence.canCopyLocalDraft ? result.recovery : null);
      options.onOpened(result.document.kind);
      options.setNotice(options.remoteHost ? 'Документ открыт' : 'Локальный документ открыт');
      return true;
    } catch (error) {
      options.setNotice(error instanceof Error ? error.message : String(error));
      return false;
    }
  }, [options.onOpened, options.persistence, options.remoteHost, options.setNotice]);

  const dialog = pending && <LocalRecoveryDialog record={pending} close={() => setPending(null)}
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
  return { save, open, dialog, onNewerEdits };
}
