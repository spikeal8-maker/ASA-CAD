import type { CadProjectHost } from '../contracts/application';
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
    this.ownPending = null;
    this.revision = remote.revision;
    return { document: remote.document, revision: remote.revision, recovery };
  }

  async save(document: CadDocument): Promise<{ revision: number }> {
    if (this.revision === null) throw new Error('CadProjectSession.open() must run before save()');
    const epoch = this.revisionEpoch;
    const mutationId = this.createMutationId();
    const record: CadRecoveryRecord = {
      projectKey: this.options.projectKey,
      document: parseCadDocument(serializeCadDocument(document)),
      baseRevision: this.revision,
      savedAt: (this.options.now ?? (() => new Date()))().toISOString(),
      pendingMutationId: mutationId,
    };

    await this.options.recovery.save(record, this.options.copyLocalDraft ? this.ownPending : undefined);
    if (this.options.copyLocalDraft && epoch === this.revisionEpoch) this.ownPending = record;
    const result = await this.options.host.save({
      document: record.document,
      baseRevision: record.baseRevision,
      mutationId,
    });
    this.acknowledgeRevision(result.revision, epoch);
    await this.options.recovery.clearAcknowledged(this.options.projectKey, mutationId);
    if (this.ownPending === record) this.ownPending = null;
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

    const result = await this.options.host.save({
      document: record.document,
      baseRevision: record.baseRevision,
      mutationId: record.pendingMutationId,
    });
    this.acknowledgeRevision(result.revision, epoch);
    await this.options.recovery.clearAcknowledged(this.options.projectKey, record.pendingMutationId);
    return result;
  }

  async discardRecovery(): Promise<void> {
    await this.options.recovery.clear(this.options.projectKey);
  }

  private acknowledgeRevision(revision: number, epoch: number): void {
    // A completed open owns a new optimistic base; older ACKs cannot replace it.
    if (epoch === this.revisionEpoch) this.revision = Math.max(this.revision ?? 0, revision);
  }

  private createMutationId(): string {
    if (this.options.mutationIdFactory) return this.options.mutationIdFactory();
    if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
    return `cad-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  }
}
