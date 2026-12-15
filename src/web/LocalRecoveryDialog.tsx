import { useState } from 'react';
import type { CadRecoveryRecord } from '../host/CadRecoveryStore';
import { DocumentModal } from './NewDocumentDialog';

export function LocalRecoveryDialog(props: {
  record: CadRecoveryRecord;
  keep(): Promise<string | void>;
  close(): void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async () => {
    if (busy) return;
    setBusy(true);
    try { setError(await props.keep() || ''); }
    catch (reason) {
      setError(reason instanceof DOMException && reason.name === 'QuotaExceededError'
        ? 'Нет места для копии. Черновик сохранён в браузере. Освободите место и повторите попытку.'
        : reason instanceof Error ? reason.message : String(reason));
    } finally { setBusy(false); }
  };
  return <DocumentModal title="Остались несохранённые изменения" onClose={() => { if (!busy) props.close(); }}>
    <div className="cad-recovery-copy">
      <div>В браузере есть другой вариант проекта «{props.record.document.title}».
        Сохраните его отдельной копией, чтобы продолжить работу с открытой версией.</div>
      <div>Копия появится в списке проектов с пометкой «восстановлено». Исходный проект останется без изменений.</div>
      {error && <div role="alert">{error}</div>}
    </div>
    <footer>
      <button type="button" disabled={busy} onClick={props.close}>Позже</button>
      <button type="button" className="primary" disabled={busy} onClick={() => void save()}>Создать копию</button>
    </footer>
  </DocumentModal>;
}
