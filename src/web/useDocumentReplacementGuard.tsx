import { useLayoutEffect, useCallback, useContext, useState } from 'react';
import { serializeCadDocument, type CadDocument, type CadDocumentKind } from '../contracts/document';
import { NewDocumentDialog } from './NewDocumentDialog';
import { LocalEditorContext } from './launcher/LocalEditorContext';
import { UnsavedChangesDialog } from './UnsavedChangesDialog';

type ReplacementAction = 'new' | 'open';

interface DocumentReplacementGuardOptions {
  dirty: boolean;
  document: Readonly<CadDocument>;
  save(): Promise<boolean>;
  open(): Promise<boolean>;
  onCreate(kind: CadDocumentKind): void | Promise<void>;
}

export function useDocumentReplacementGuard(options: DocumentReplacementGuardOptions) {
  const local = useContext(LocalEditorContext);
  const [newDialogOpen, setNewDialogOpen] = useState(false);
  const [pending, setPending] = useState<ReplacementAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [pendingEdit, setPendingEdit] = useState<{apply():Promise<boolean>} | null>(null);
  const [cleanFingerprint, setCleanFingerprint] = useState<string | null>(null);
  const fingerprint = serializeCadDocument(options.document);
  const dirty = !!pendingEdit || options.dirty && cleanFingerprint !== fingerprint;

  const session=local?.session;
  useLayoutEffect(()=>{
    session?.update(options.document.title,options.document.kind,dirty);
  },[session?.active,options.document.title,options.document.kind,dirty]);
  useLayoutEffect(()=>{
    if(!session)return;
    session.pending.current=pendingEdit;
    return ()=>{ session.pending.current=null; };
  },[session?.pending,pendingEdit]);
  const saveDocument = useCallback(async () => {
    if (pendingEdit && !await pendingEdit.apply()) return false;
    const savedFingerprint = serializeCadDocument(options.document);
    const saved = await options.save();
    if (saved) setCleanFingerprint(savedFingerprint);
    return saved;
  }, [options.document, pendingEdit, options.save]);

  const perform = useCallback(async (action: ReplacementAction) => {
    if (action === 'new') {
      setNewDialogOpen(true);
      return true;
    }
    return options.open();
  }, [options.open]);

  const request = useCallback(async (action: ReplacementAction) => {
    // Local projects have separate slots. Navigation handles unsaved changes on leaving the current one.
    if (local) {
      local.choose(action, () => { if (dirty) setPending('open'); else void perform('open'); });
      return;
    }
    if (dirty) {
      setPending(action);
      return;
    }
    await perform(action);
  }, [dirty, perform, local]);

  const newDocument = useCallback(async () => request('new'), [request]);
  const openDocument = useCallback(async () => request('open'), [request]);
  const cancel = useCallback(() => { if (!busy) setPending(null); }, [busy]);

  const discard = useCallback(async () => {
    if (!pending || busy) return;
    const action = pending;
    setPending(null);
    await perform(action);
  }, [busy, pending, perform]);

  const saveAndContinue = useCallback(async () => {
    if (!pending || busy) return;
    const action = pending;
    setBusy(true);
    try {
      if (!(await saveDocument())) return;
      setPending(null);
      await perform(action);
    } finally {
      setBusy(false);
    }
  }, [busy, pending, perform, saveDocument]);

  const createDocument = useCallback(async (kind: CadDocumentKind) => {
    await options.onCreate(kind);
    setNewDialogOpen(false);
  }, [options.onCreate]);

  const dialogs = (
    <>
      <NewDocumentDialog open={newDialogOpen} onClose={() => setNewDialogOpen(false)} onCreate={createDocument} />
      <UnsavedChangesDialog open={pending !== null} action={pending} busy={busy} onSaveAndContinue={saveAndContinue} onDiscard={discard} onCancel={cancel} />
    </>
  );

  return { newDocument, openDocument, saveDocument, dirty, dialogs, setPendingEdit, pendingEdit };
}
