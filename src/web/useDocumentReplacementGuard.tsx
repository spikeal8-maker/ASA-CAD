import { useEditorMode } from './EditorMode';
import { temporaryHole } from './fusion/HoleWizard';
import { useLabAutosave } from './useLabAutosave';
import { LabMode } from './launcher/LabProject';
import { LabNewProject } from './launcher/LabNewProject';
import { CadNavigationContext } from './launcher/CadNavigation';
import { useLayoutEffect, useCallback, useContext, useMemo, useRef, useState } from 'react';
import type { CadApplicationState } from '../contracts/application';
import { serializeCadDocument, type CadDocument, type CadDocumentKind } from '../contracts/document';
import { NewDocumentDialog } from './NewDocumentDialog';
import { LocalEditorContext } from './launcher/LocalEditorContext';
import { UnsavedChangesDialog } from './UnsavedChangesDialog';

type ReplacementAction = 'new' | 'open';

interface DocumentReplacementGuardOptions {
  startup: string;
  requiresExplicitSave: boolean;
  retryAt?: number;
  awaitingConfirmation?: boolean;
  state: Readonly<CadApplicationState>;
  document: Readonly<CadDocument>;
  save(automatic?: boolean): Promise<boolean>;
  onNewerEdits(): void;
  open(): Promise<boolean>;
  onCreate(kind: CadDocumentKind): void | Promise<void>;
}

export function useDocumentReplacementGuard(options: DocumentReplacementGuardOptions) {
  const editorMode = useEditorMode();
  const local = useContext(LocalEditorContext);
  const lab = useContext(LabMode);
  const navigation = useContext(CadNavigationContext);
  const [newDialogOpen, setNewDialogOpen] = useState(false);
  const [pending, setPending] = useState<ReplacementAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [pendingEdit, setPendingEdit] = useState<{apply():Promise<boolean>} | null>(null);
  // Commands can edit the document in place. The application publishes new
  // state for each change, while unrelated panel renders retain that state.
  const fingerprint = useMemo(() => serializeCadDocument(options.document), [options.document, options.state]);
  const [cleanFingerprint, setCleanFingerprint] = useState(fingerprint);
  const activeSave = useRef<Promise<boolean> | null>(null);
  const [saving, setSaving] = useState(false);
  const currentFingerprint = useRef(fingerprint);
  const dirty = saving || !!pendingEdit || !!options.awaitingConfirmation ||
    options.state.dirty && cleanFingerprint !== fingerprint;

  useLayoutEffect(() => {
    currentFingerprint.current = fingerprint;
    if (!options.state.dirty) {
      // Reopening the same project can load a different revision. Retire
      // any in-flight acknowledgements and adopt the newly opened contents.
      activeSave.current = null;
      setSaving(false);
      setCleanFingerprint(fingerprint);
    }
  }, [options.document, options.state.dirty, fingerprint]);

  const session=local?.session;
  useLayoutEffect(()=>{
    if(options.startup==='ready')session?.update(options.document.title,options.document.kind,dirty);
  },[session?.active,session?.mode,options.startup,options.document.title,options.document.kind,dirty]);
  useLayoutEffect(()=>{
    if(!session)return;
    session.pending.current=pendingEdit;
    return ()=>{ session.pending.current=null; };
  },[session?.pending,pendingEdit]);
  const commit = useCallback((automatic = false) => {
    // Covers tab autosave and leave prompts, including callbacks captured before the wizard opened.
    // A confirmed "Выйти без сохранения" also causes visibilitychange.
    if ((lab && navigation?.leavingLab()) || temporaryHole(editorMode,options.document.documentId)) return Promise.resolve(false);
    // A click on Save or Save and leave can coincide with a background PUT.
    if (activeSave.current) return lab && !pendingEdit ? activeSave.current : Promise.resolve(false);
    const request: Promise<boolean> = Promise.resolve().then(async () => {
      if (pendingEdit && !await pendingEdit.apply()) return false;
      if (request !== activeSave.current) return false;
      const savedFingerprint = serializeCadDocument(options.document);
      const saved = await options.save(automatic);
      if (!saved || request !== activeSave.current) return false;
      setCleanFingerprint(savedFingerprint);
      if (currentFingerprint.current === savedFingerprint) return true;
      options.onNewerEdits();
      return false;
    }).finally(() => {
      if (activeSave.current === request) {
        activeSave.current = null;
        setSaving(false);
      }
    });
    activeSave.current = request;
    setSaving(true);
    return request;
  }, [editorMode, lab, navigation, options.document, pendingEdit, options.save, options.onNewerEdits]);
  const saveLab = useLabAutosave({
    dirty: !!lab && dirty && options.startup === 'ready' && !options.requiresExplicitSave,
    ready: !saving && !pendingEdit && !newDialogOpen &&
      (options.document.kind !== 'part' || options.state.recompute.status === 'clean') &&
      !temporaryHole(editorMode, options.document.documentId),
    fingerprint, commit, retryAt: options.retryAt,
  });
  const saveDocument = lab ? saveLab : commit;
  useLayoutEffect(()=>{
    if(!lab)return;
    lab.prepare.current=async()=>!dirty||await saveDocument();
    return ()=>{lab.prepare.current=null;};
  },[lab,dirty,saveDocument]);

  const perform = useCallback(async (action: ReplacementAction) => {
    if (action === 'new') {
      setNewDialogOpen(true);
      return true;
    }
    return options.open();
  }, [options.open]);

  const request = useCallback(async (action: ReplacementAction) => {
    if (lab && navigation) {
      if (action === 'new') setNewDialogOpen(true);
      else await navigation.leaveLab('projects');
      return;
    }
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
  }, [dirty, perform, local, lab, navigation]);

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
      {lab ? newDialogOpen && <LabNewProject dirty={dirty} save={saveDocument} close={()=>setNewDialogOpen(false)} />
        : <NewDocumentDialog open={newDialogOpen} onClose={() => setNewDialogOpen(false)} onCreate={createDocument} />}
      <UnsavedChangesDialog open={pending !== null} action={pending} busy={busy} onSaveAndContinue={saveAndContinue} onDiscard={discard} onCancel={cancel} />
    </>
  );

  return { newDocument, openDocument, saveDocument, dirty, dialogs, setPendingEdit, pendingEdit };
}
