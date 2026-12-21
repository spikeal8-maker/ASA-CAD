import type { CadApplication } from '../contracts/application';
import { parseCadDocument, serializeCadDocument, type CadDocument } from '../contracts/document';
import type { CadProjectSession, CadProjectSessionOpenResult } from './CadProjectSession';
import type { CadRecoveryRecord } from './CadRecoveryStore';
import type { HostedConflict } from './HostedDraftAccess';

export type CadPersistenceApplication = Pick<CadApplication, 'getDocument' | 'replaceDocument'>;

export interface CadPersistedDocumentPresence {
  hasPersistedDocument(): boolean | Promise<boolean>;
}

/**
 * Editor-facing persistence controller. UI code asks to save/open; host,
 * revision, mutation and recovery mechanics remain behind CadProjectSession.
 */
export class CadEditorPersistence {
  private initialization: Promise<CadProjectSessionOpenResult> | null = null;

  constructor(
    private readonly application: CadPersistenceApplication,
    private readonly session: CadProjectSession,
    private readonly presence?: CadPersistedDocumentPresence,
  ) {}

  async hasPersistedDocument(): Promise<boolean> {
    return this.presence ? this.presence.hasPersistedDocument() : true;
  }

  async save(): Promise<{ revision: number }> {
    // Capture the same revision the user requested, even on a slow first open.
    const snapshot = this.snapshotDocument();
    await this.ensureSessionOpened();
    return this.session.save(snapshot);
  }

  async open(): Promise<CadProjectSessionOpenResult> {
    const result = await this.session.open();
    this.initialization = Promise.resolve(result);
    await this.application.replaceDocument(result.document);
    return result;
  }

  getRevision(): number | null {
    return this.session.getRevision();
  }

  get canCopyLocalDraft() { return this.session.canCopyLocalDraft; }
  get awaitingConfirmation() { return this.session.awaitingConfirmation; }

  get hosted() { return this.session.hosted; }

  inspectConflict() { return this.session.inspectConflict(); }

  checkConflict(conflict: HostedConflict, confirmed = false) { return this.session.checkConflict(conflict, confirmed); }

  canReopen(conflict: HostedConflict) {
    return this.session.getRevision() === conflict.record.baseRevision &&
      this.session.matchesRecovery(this.application.getDocument(), conflict.record.document);
  }

  localDraft() { return this.session.localDraft(); }

  keepLocalCopy(record: CadRecoveryRecord) { return this.session.keepLocalCopy(record); }

  private async ensureSessionOpened(): Promise<CadProjectSessionOpenResult> {
    if (!this.initialization) {
      this.initialization = this.session.open().catch((error) => {
        this.initialization = null;
        throw error;
      });
    }
    return this.initialization;
  }

  private snapshotDocument(): CadDocument {
    // Persist an ordinary serializable DTO, never a mutable reference owned by
    // the running application or any runtime/native object.
    return parseCadDocument(serializeCadDocument(this.application.getDocument()));
  }
}
