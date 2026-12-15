import { useState } from 'react';
import type { HostedConflict } from '../host/HostedDraftAccess';
import { serializeCadDocument, type CadDocument } from '../contracts/document';
import { DocumentModal } from './NewDocumentDialog';
import { dimensionLabel, dimensionUnit } from './SketchDimensionPresentation';

function describe(doc: CadDocument) {
  const sizes = doc.kind === 'part' ? doc.dimensions.slice(0, 3).map(d =>
    dimensionLabel(d.name, d.type) + ' ' + d.value + ' ' + dimensionUnit(d.type)) : [];
  return ['«' + doc.title + '»', ...sizes].join(' · ');
}

export function HostedRecoveryDialog(props: {
  conflict: HostedConflict;
  reopen: boolean;
  check(confirmed: boolean): Promise<void>;
  close(): void;
}) {
  const { record, remote } = props.conflict;
  const [busy, setBusy] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [error, setError] = useState('');
  const act = async (confirmed: boolean) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await props.check(confirmed);
      if (confirmed) return;
      const file = new Blob([serializeCadDocument(record.document)], { type: 'application/json' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(file);
      link.download = 'ASA-CAD-recovery-' + record.baseRevision + '.json';
      try { link.click(); } finally { setTimeout(() => URL.revokeObjectURL(link.href), 60000); }
      // Starting a browser download is not proof that the file reached disk.
      setDownloaded(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally { setBusy(false); }
  };
  return <DocumentModal title="Две версии проекта" onClose={() => { if (!busy) props.close(); }}>
    <div className="cad-recovery-copy">
      <div><strong>Черновик</strong> на основе версии {record.baseRevision} — {describe(record.document)}</div>
      <div><strong>ASA Lab</strong>, версия {remote.revision} — {describe(remote.document)}</div>
      <div>{downloaded
        ? 'Проверьте, что файл скачан. После подтверждения черновик в браузере удалится.'
        : 'Скачайте свой вариант, чтобы открыть его как отдельную копию. Серверный проект останется без изменений.'}</div>
      {error && <div role="alert">{error}</div>}
    </div>
    <footer style={{ flexWrap: 'wrap' }}>
      <button type="button" disabled={busy} onClick={props.close}>Позже</button>
      <button type="button" disabled={busy} onClick={() => void act(false)}>Скачать копию</button>
      {downloaded && <button type="button" className="primary" disabled={busy} onClick={() => void act(true)}>
        {props.reopen ? 'Файл сохранён, открыть версию ASA Lab' : 'Файл сохранён, продолжить'}
      </button>}
    </footer>
  </DocumentModal>;
}
