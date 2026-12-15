import type { CadProjectHost } from '../contracts/application';
import { createCadMutationId } from './CadMutationId';
import { sameJsonValue } from './sameJsonValue';
import { parseCadDocument, serializeCadDocument, type CadDocument } from '../contracts/document';
import { PendingRecoveryError, sameRecovery, type CadRecoveryRecord, type CadRecoveryStore } from './CadRecoveryStore';

export interface CadProjectSessionOptions {
  projectKey: string;
  host: CadProjectHost;
  recovery: CadRecoveryStore;
  copyLocalDraft?: (document: CadDocument) => void | Promise<void>;
  mutationIdFactory?: () => string;
  now?: () => Date;
}

export interface CadProjectSessionOpenResult {
  document: CadDocument;
  revision: number;
  recovery: CadRecoveryRecord | null;
}

/**
 * Coordinates authoritative host persistence with local crash/network recovery.
 * It never computes geometry and never decides that local recovery is newer
 * authority automatically; the caller must explicitly restore it.
 */
export class CadProjectSession {
  private revision: number | null = null;
  private revisionEpoch = 0;
  private ownPending: CadRecoveryRecord | null = null;
  private replaceableOnOpen: CadRecoveryRecord | null = null;
  private copied: CadRecoveryRecord | null = null;

  constructor(private readonly options: CadProjectSessionOptions) {
    if (!options.projectKey) throw new Error('projectKey is required');
  }

  getRevision(): number | null {
    return this.revision;
  }

  async open(): Promise<CadProjectSessionOpenResult> {
    const [remote, recovery] = await Promise.all([
      this.options.host.load(),
      this.options.recovery.load(this.options.projectKey),
    ]);
    this.revisionEpoch += 1;
    // A new epoch cannot replay a previous request implicitly. A server save
    // may replace only this session's slot or a snapshot already present remotely.
    this.replaceableOnOpen = !this.options.copyLocalDraft && recovery &&
      (sameRecovery(this.ownPending ?? this.replaceableOnOpen, recovery) ||
        (remote.revision > recovery.baseRevision && sameJsonValue(remote.document, recovery.document)))
      ? recovery : null;
    this.ownPending = null;
    this.revision = remote.revision;
    return { document: remote.document, revision: remote.revision, recovery };
  }

  async save(document: CadDocument): Promise<{ revision: number }> {
    if (this.revision === null) throw new Error('CadProjectSession.open() must run before save()');
    const epoch = this.revisionEpoch;
    const serialized = serializeCadDocument(document);
    const pending = this.ownPending;
    // A second Save after a lost response must replay our exact request. Never
    // borrow a pending write from another tab or overwrite its recovery slot.
    if (!this.options.copyLocalDraft && pending?.pendingMutationId &&
        pending.baseRevision === this.revision && serializeCadDocument(pending.document) === serialized) {
      return this.submit(pending, pending.pendingMutationId, epoch);
    }
    const mutationId = this.options.mutationIdFactory ? this.options.mutationIdFactory() : createCadMutationId();
    const record: CadRecoveryRecord = {
      projectKey: this.options.projectKey,
      document: parseCadDocument(serialized),
      baseRevision: this.revision,
      savedAt: (this.options.now ?? (() => new Date()))().toISOString(),
      pendingMutationId: mutationId,
    };

    try {
      await this.options.recovery.save(record, pending ?? this.replaceableOnOpen);
    } catch (error) {
      if (error instanceof PendingRecoveryError && !this.options.copyLocalDraft) {
        throw new Error('В этом проекте есть неподтверждённый черновик. Проверьте исходную вкладку. Текущие изменения остались открыты.');
      }
      throw error;
    }
    if (epoch === this.revisionEpoch) {
      this.ownPending = record;
      this.replaceableOnOpen = null;
    }
    return this.submit(record, mutationId, epoch);
  }

  private async submit(record: CadRecoveryRecord, mutationId: string, epoch: number) {
    const result = await this.options.host.save({
      document: record.document,
      baseRevision: record.baseRevision,
      mutationId,
    });
    this.acknowledgeRevision(result.revision, epoch);
    await this.options.recovery.clearAcknowledged(this.options.projectKey, mutationId);
    if (epoch === this.revisionEpoch && this.ownPending?.pendingMutationId === mutationId) this.ownPending = null;
    return result;
  }

  get canCopyLocalDraft(): boolean { return !!this.options.copyLocalDraft; }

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
    const epoch = this.revisionEpoch;
    const record = await this.options.recovery.load(this.options.projectKey);
    if (!record) return null;
    if (!record.pendingMutationId) throw new Error('Recovery record has no mutationId');

    return this.submit(record, record.pendingMutationId, epoch);
  }

  async discardRecovery(): Promise<void> {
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
