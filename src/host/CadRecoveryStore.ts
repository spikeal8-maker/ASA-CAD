import type { CadDocument } from '../contracts/document';
import { migrateCadDocument, serializeCadDocument } from '../contracts';

export interface CadRecoveryRecord {
  projectKey: string;
  document: CadDocument;
  baseRevision: number;
  savedAt: string;
  pendingMutationId?: string;
}

export interface CadRecoveryStore {
  load(projectKey: string): Promise<CadRecoveryRecord | null>;
  save(record: CadRecoveryRecord, previous?: CadRecoveryRecord | null): Promise<void>;
  clearAcknowledged(projectKey: string, mutationId: string): Promise<void>;
  clear(projectKey: string, copied?: CadRecoveryRecord): Promise<void>;
}

interface StoredRecoveryRecord {
  projectKey: string;
  serializedDocument: string;
  baseRevision: number;
  savedAt: string;
  pendingMutationId?: string;
}

export class PendingRecoveryError extends Error {
  constructor() {
    super('В этом проекте остались несохранённые изменения. Сначала сохраните их отдельной копией.');
  }
}

// Compare the entire snapshot so legacy records without mutation IDs are protected too.
export function sameRecovery(a: CadRecoveryRecord | null, b: CadRecoveryRecord): boolean {
  return a !== null && a.projectKey === b.projectKey && a.pendingMutationId === b.pendingMutationId
    && a.baseRevision === b.baseRevision && a.savedAt === b.savedAt
    && serializeCadDocument(a.document) === serializeCadDocument(b.document);
}

// undefined keeps the unconditional store API. null only permits an empty slot.
function matches(current: StoredRecoveryRecord | undefined, previous?: CadRecoveryRecord | null): boolean {
  if (!current || previous === undefined) return true;
  return previous !== null && sameRecovery({ ...current, document: migrateCadDocument(current.serializedDocument) }, previous);
}

/** Browser crash/network recovery only. ASA Lab remains cross-device authority. */
export class IndexedDbCadRecoveryStore implements CadRecoveryStore {
  constructor(
    private readonly indexedDb: IDBFactory = globalThis.indexedDB,
    private readonly databaseName = 'asa-cad-recovery',
    private readonly storeName = 'projects',
  ) {
    if (!indexedDb) throw new Error('IndexedDB is unavailable');
  }

  async load(projectKey: string): Promise<CadRecoveryRecord | null> {
    const db = await this.open();
    try {
      const stored = await this.request<StoredRecoveryRecord | undefined>(
        db.transaction(this.storeName, 'readonly').objectStore(this.storeName).get(projectKey),
      );
      if (!stored) return null;
      return {
        projectKey: stored.projectKey,
        document: migrateCadDocument(stored.serializedDocument),
        baseRevision: stored.baseRevision,
        savedAt: stored.savedAt,
        pendingMutationId: stored.pendingMutationId,
      };
    } finally {
      db.close();
    }
  }

  async save(record: CadRecoveryRecord, previous?: CadRecoveryRecord | null): Promise<void> {
    if (!record.projectKey) throw new Error('projectKey is required');
    if (!Number.isSafeInteger(record.baseRevision) || record.baseRevision < 0) {
      throw new Error('baseRevision must be a non-negative integer');
    }
    const stored: StoredRecoveryRecord = {
      projectKey: record.projectKey,
      serializedDocument: serializeCadDocument(record.document),
      baseRevision: record.baseRevision,
      savedAt: record.savedAt,
      pendingMutationId: record.pendingMutationId,
    };
    await this.update(record.projectKey, previous, store => store.put(stored));
  }

  async clear(projectKey: string, copied?: CadRecoveryRecord): Promise<void> {
    await this.update(projectKey, copied, store => store.delete(projectKey));
  }

  private async update(
    key: string, previous: CadRecoveryRecord | null | undefined, write: (store: IDBObjectStore) => void,
  ): Promise<void> {
    const db = await this.open();
    try {
      const tx = db.transaction(this.storeName, 'readwrite');
      const store = tx.objectStore(this.storeName);
      let blocked = false;
      if (previous === undefined) write(store);
      else {
        // Never allow another tab to slip a new record between the check and the write.
        const request = store.get(key);
        request.onsuccess = () => {
          try {
            if (matches(request.result, previous)) write(store);
            else blocked = true;
          } catch { tx.abort(); }
        };
      }
      await this.transaction(tx);
      if (blocked) throw new PendingRecoveryError();
    } finally {
      db.close();
    }
  }

  async clearAcknowledged(projectKey: string, mutationId: string): Promise<void> {
    if (!mutationId) throw new Error('mutationId is required');
    const db = await this.open();
    try {
      const tx = db.transaction(this.storeName, 'readwrite');
      const store = tx.objectStore(this.storeName);
      const request = store.get(projectKey);
      request.onsuccess = () => {
        // Compare and delete in the same transaction, before another writer can replace the record.
        if (request.result?.pendingMutationId === mutationId) store.delete(projectKey);
      };
      await this.transaction(tx);
    } finally {
      db.close();
    }
  }

  private open(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = this.indexedDb.open(this.databaseName, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(this.storeName)) {
          db.createObjectStore(this.storeName, { keyPath: 'projectKey' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed'));
    });
  }

  private request<T>(request: IDBRequest<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
    });
  }

  private transaction(tx: IDBTransaction): Promise<void> {
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
    });
  }
}

export class MemoryCadRecoveryStore implements CadRecoveryStore {
  private readonly records = new Map<string, StoredRecoveryRecord>();

  async load(projectKey: string): Promise<CadRecoveryRecord | null> {
    const stored = this.records.get(projectKey);
    if (!stored) return null;
    return {
      projectKey: stored.projectKey,
      document: migrateCadDocument(stored.serializedDocument),
      baseRevision: stored.baseRevision,
      savedAt: stored.savedAt,
      pendingMutationId: stored.pendingMutationId,
    };
  }

  async save(record: CadRecoveryRecord, previous?: CadRecoveryRecord | null): Promise<void> {
    if (!matches(this.records.get(record.projectKey), previous)) throw new PendingRecoveryError();
    this.records.set(record.projectKey, {
      projectKey: record.projectKey,
      serializedDocument: serializeCadDocument(record.document),
      baseRevision: record.baseRevision,
      savedAt: record.savedAt,
      pendingMutationId: record.pendingMutationId,
    });
  }

  async clearAcknowledged(projectKey: string, mutationId: string): Promise<void> {
    if (!mutationId) throw new Error('mutationId is required');
    if (this.records.get(projectKey)?.pendingMutationId === mutationId) this.records.delete(projectKey);
  }

  async clear(projectKey: string, copied?: CadRecoveryRecord): Promise<void> {
    if (!matches(this.records.get(projectKey), copied)) throw new PendingRecoveryError();
    this.records.delete(projectKey);
  }
}
