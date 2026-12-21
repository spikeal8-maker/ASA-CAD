import type { CadProjectHost, CadProjectLoadResult } from '../contracts/application';
import type { CadEditorMode } from '../browser/editorModes';
import { createCadMutationId } from './CadMutationId';
import { AsaLabCadRevisionConflictError, CadHostHttpError, CadHostNetworkError } from './AsaLabCadProjectHost';
import { sameJsonValue } from './sameJsonValue';
import { hostedConflict, type HostedConflict, type HostedDraftAccess } from './HostedDraftAccess';
import { parseCadDocument, serializeCadDocument, type CadDocument } from '../contracts/document';
import { PendingRecoveryError, sameRecovery, type CadRecoveryRecord, type CadRecoveryStore } from './CadRecoveryStore';

export interface CadProjectSessionOptions {
  projectKey: string;
  host: CadProjectHost;
  recovery: CadRecoveryStore;
  hosted?: HostedDraftAccess;
  editor?: () => CadEditorMode;
  capturePreview?: () => string | undefined;
  renderPreview?: (document:CadDocument, signal:AbortSignal) => Promise<string|undefined>;
  copyLocalDraft?: (document: CadDocument) => void | Promise<void>;
  mutationIdFactory?: () => string;
  now?: () => Date;
}

export interface CadProjectSessionOpenResult extends CadProjectLoadResult {
  recovery: CadRecoveryRecord | null;
}

/**
 * Coordinates authoritative host persistence with local crash/network recovery.
 * It never computes geometry and never decides that local recovery is newer
 * authority automatically; the caller must explicitly restore it.
 */
export class CadProjectSession {
  private key: string;
  private revision: number | null = null;
  private revisionEpoch = 0;
  private saveGeneration = 0;
  private ownPending: CadRecoveryRecord | null = null;
  private replaceableOnOpen: CadRecoveryRecord | null = null;
  private copied: CadRecoveryRecord | null = null;
  private rendering?: AbortController;

  constructor(private readonly options: CadProjectSessionOptions) {
    if (!options.projectKey) throw new Error('projectKey is required');
    this.key = options.projectKey;
  }

  getRevision(): number | null {
    return this.revision;
  }

  async open(): Promise<CadProjectSessionOpenResult> {
    // Bind before the first GET. A different account may sign in in another
    // tab while the server or IndexedDB read is in flight.
    const key = this.options.hosted ? await this.options.hosted.verify(this.options.projectKey) : this.options.projectKey;
    const remote = await this.options.host.load();
    const recovery = await this.options.recovery.load(key);
    if (this.options.hosted) await this.options.hosted.verify(this.options.projectKey);
    this.key = key;
    this.rendering?.abort();
    this.revisionEpoch += 1;
    // A new epoch cannot replay a previous request implicitly. A server save
    // may replace only this session's slot or a snapshot already present remotely.
    this.replaceableOnOpen = !this.options.copyLocalDraft && recovery &&
      ((!this.options.hosted && sameRecovery(this.ownPending ?? this.replaceableOnOpen, recovery)) ||
        (remote.revision > recovery.baseRevision && sameJsonValue(remote.document, recovery.document)))
      ? recovery : null;
    this.ownPending = null;
    this.revision = remote.revision;
    return { ...remote, recovery };
  }

  matchesRecovery(document: CadDocument, saved: CadDocument): boolean {
    // A shell change is presentation-only. A retry must replay the exact
    // editor metadata and mutationId captured by the first attempt.
    if (!this.options.editor || !this.options.hosted || !saved.metadata?.cadEditor)
      return sameJsonValue(document, saved);
    return sameJsonValue({ ...document, metadata:{ ...document.metadata, cadEditor:saved.metadata.cadEditor } }, saved);
  }

  async save(document: CadDocument): Promise<{ revision: number }> {
    if (this.revision === null) throw new Error('CadProjectSession.open() must run before save()');
    const epoch = this.revisionEpoch;
    const editor = this.options.hosted && this.options.editor?.();
    const serialized = serializeCadDocument(editor
      ? {...document, metadata:{ ...document.metadata, cadEditor:editor }} : document);
    // Capture before the first await. Edits made while awaiting the PUT must
    // not appear on a card for the previous revision.
    let preview: string | undefined;
    try { if (document.kind==='part') preview = this.options.capturePreview?.(); } catch { /* Optional rasterization. */ }
    const pending = this.ownPending;
    const replay = !this.options.copyLocalDraft && pending?.pendingMutationId &&
      pending.baseRevision === this.revision && this.matchesRecovery(parseCadDocument(serialized), pending.document);
    if (this.options.hosted) {
      // The actor check can finish out of order. Never give an older snapshot
      // a newer base revision or authority to replace another request's slot.
      const generation = ++this.saveGeneration;
      const base = this.revision;
      let acknowledged: number | undefined;
      try {
        await this.options.hosted.verify(this.options.projectKey);
        // The previous PUT may have reached the server despite a lost reply.
        // A changed draft (including Undo) cannot reuse that mutation ID.
        // Adopt only our own exact next revision. A different remote edit
        // keeps the old base and goes through the usual conflict check.
        if (pending?.pendingMutationId && pending.baseRevision === base && !replay) {
          const remote = await this.options.host.load();
          await this.options.hosted.verify(this.options.projectKey);
          if (remote.revision === base + 1 && sameJsonValue(remote.document, pending.document))
            acknowledged = remote.revision;
        }
      } catch (error) {
        const message = 'Не удалось подтвердить сеанс ASA Lab. Новая копия не создана. Не закрывайте вкладку и повторите сохранение.';
        // Fetch rejects with TypeError on transport failure. A changed actor
        // instead needs an explicit reopen, never an automatic retry.
        if (error instanceof TypeError || error instanceof CadHostNetworkError) throw new CadHostNetworkError(message);
        if (error instanceof CadHostHttpError) throw new CadHostHttpError(error.status, error.code, message, error.retryAt);
        throw new Error(message);
      }
      if (generation !== this.saveGeneration || epoch !== this.revisionEpoch ||
          base !== this.revision || pending !== this.ownPending) {
        throw new Error('Запрос на сохранение устарел. Проверьте последнюю версию.');
      }
      if (acknowledged !== undefined) this.acknowledgeRevision(acknowledged, epoch);
    }
    // A second Save after a lost response must replay our exact request. Never
    // borrow a pending write from another tab or overwrite its recovery slot.
    if (replay && pending?.pendingMutationId) {
      return this.submit(pending, pending.pendingMutationId, epoch, preview);
    }
    const mutationId = this.options.mutationIdFactory ? this.options.mutationIdFactory() : createCadMutationId();
    const record: CadRecoveryRecord = {
      projectKey: this.key,
      document: parseCadDocument(serialized),
      baseRevision: this.revision,
      savedAt: (this.options.now ?? (() => new Date()))().toISOString(),
      pendingMutationId: mutationId,
    };

    try {
      await this.options.recovery.save(record, pending ?? this.replaceableOnOpen);
    } catch (error) {
      if (error instanceof PendingRecoveryError && !this.options.copyLocalDraft && !this.options.hosted) {
        throw new Error('В этом проекте есть неподтверждённый черновик. Проверьте исходную вкладку. Текущие изменения остались открыты.');
      }
      throw error;
    }
    if (epoch === this.revisionEpoch) {
      this.ownPending = record;
      this.replaceableOnOpen = null;
    }
    return this.submit(record, mutationId, epoch, preview);
  }

  private async submit(record: CadRecoveryRecord, mutationId: string, epoch: number, preview?: string) {
    if (this.options.hosted && epoch !== this.revisionEpoch) throw new Error('Проект уже открыт заново.');
    let result;
    try {
      result = await this.options.host.save({ document: record.document, baseRevision: record.baseRevision, mutationId });
    } catch (error) {
      if (this.options.hosted && error instanceof AsaLabCadRevisionConflictError && this.ownPending === record) {
        this.ownPending = null; // Only an explicit copy may release a known conflict.
      }
      throw error;
    }
    this.acknowledgeRevision(result.revision, epoch);
    if (this.options.host.saveSnapshot && epoch === this.revisionEpoch && this.revision === result.revision) {
      this.rendering?.abort();
      // Project Core rejects stale previews. A card error cannot revoke a durable draft.
      if (preview) void this.options.host.saveSnapshot({ imageDataUrl: preview, sourceRevision: result.revision }).catch(() => {});
      else if (this.options.renderPreview && record.document.kind!=='part') {
        const {signal}=this.rendering=new AbortController();
        const sourceRevision=result.revision;
        void this.options.renderPreview(record.document,signal).then(async imageDataUrl=>{
          if (!imageDataUrl||signal.aborted)return;
          await this.options.hosted?.verify(this.options.projectKey);
          if (!signal.aborted)await this.options.host.saveSnapshot?.({imageDataUrl,sourceRevision});
        }).catch(()=>{});
      }
    }
    await this.options.recovery.clearAcknowledged(record.projectKey, mutationId);
    if (epoch === this.revisionEpoch && this.ownPending?.pendingMutationId === mutationId) this.ownPending = null;
    return result;
  }

  get canCopyLocalDraft(): boolean { return !!this.options.copyLocalDraft; }

  get hosted() { return !!this.options.hosted; }
  get awaitingConfirmation() { return this.hosted && !!this.ownPending; }

  async inspectConflict(): Promise<HostedConflict | null> {
    if (!this.options.hosted) return null;
    const key = await this.options.hosted.verify(this.options.projectKey);
    const [remote, record] = await Promise.all([this.options.host.load(), this.options.recovery.load(key)]);
    await this.options.hosted.verify(this.options.projectKey);
    // Comparison must never advance the editor's optimistic base.
    return hostedConflict(remote, record);
  }

  async checkConflict(conflict: HostedConflict, confirmed = false): Promise<void> {
    const { record } = conflict;
    const current = await this.inspectConflict();
    if (!current || !sameRecovery(current.record, record) || current.remote.revision !== conflict.remote.revision ||
        !sameJsonValue(current.remote.document, conflict.remote.document)) {
      throw new Error('Проект или черновик изменился. Откройте проект заново.');
    }
    if (confirmed) {
      await this.options.recovery.clear(record.projectKey, record);
      if (sameRecovery(this.ownPending, record)) this.ownPending = null;
    }
  }

  async localDraft(): Promise<CadRecoveryRecord | null> {
    return this.options.copyLocalDraft ? this.options.recovery.load(this.options.projectKey) : null;
  }

  async keepLocalCopy(record: CadRecoveryRecord) {
    if (!this.options.copyLocalDraft || record.projectKey !== this.options.projectKey) {
      throw new Error('Черновик относится к другому проекту.');
    }
    const current = await this.localDraft();
    if (!sameRecovery(current, record)) return { copied: false, next: current };
    // If only cleanup failed, retry the compare/delete without duplicating the project.
    if (!sameRecovery(this.copied, record)) {
      await this.options.copyLocalDraft(record.document);
      this.copied = record;
    }
    try {
      await this.options.recovery.clear(this.options.projectKey, record);
    } catch (error) {
      if (error instanceof PendingRecoveryError) return { copied: true, next: await this.localDraft() };
      throw new Error('Копия создана. Не удалось завершить восстановление. Повторите попытку.');
    }
    this.copied = null;
    return { copied: true, next: null };
  }

  async retryRecovery(): Promise<{ revision: number } | null> {
    if (this.options.hosted) throw new Error('Повторите сохранение в исходной вкладке.');
    const epoch = this.revisionEpoch;
    const record = await this.options.recovery.load(this.options.projectKey);
    if (!record) return null;
    if (!record.pendingMutationId) throw new Error('Recovery record has no mutationId');

    return this.submit(record, record.pendingMutationId, epoch);
  }

  async discardRecovery(): Promise<void> {
    if (this.options.hosted) throw new Error('Сначала сохраните копию черновика.');
    const previous = this.ownPending;
    const replaceable = this.replaceableOnOpen;
    await this.options.recovery.clear(this.options.projectKey);
    if (this.ownPending === previous) this.ownPending = null;
    if (this.replaceableOnOpen === replaceable) this.replaceableOnOpen = null;
  }

  private acknowledgeRevision(revision: number, epoch: number): void {
    // A completed open owns a new optimistic base; older ACKs cannot replace it.
    if (epoch === this.revisionEpoch) this.revision = Math.max(this.revision ?? 0, revision);
  }
}
