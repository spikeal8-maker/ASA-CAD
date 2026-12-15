import { sameJsonValue } from './sameJsonValue';
import type { CadProjectHost, CadProjectLoadResult } from '../contracts/application';
import type { CadDocument } from '../contracts/document';
import { migrateCadDocument } from '../contracts/migrations';
import { isCadMutationId } from './CadMutationId';

export interface AsaLabCadProjectHostOptions {
  projectId: string;
  fetch?: typeof globalThis.fetch;
  apiBase?: string;
}

interface DraftEnvelope {
  document: unknown;
  revision: number;
}

/**
 * Same-origin adapter to ASA Lab Project Core. It performs persistence only;
 * there are intentionally no geometry/recompute/solver endpoints here.
 */
export class AsaLabCadProjectHost implements CadProjectHost {
  private readonly projectId: string;
  private readonly fetchImpl: typeof globalThis.fetch;
  private readonly apiBase: string;

  constructor(options: AsaLabCadProjectHostOptions) {
    if (!options.projectId) throw new Error('projectId is required');
    const fetchImpl = options.fetch ?? globalThis.fetch;
    if (typeof fetchImpl !== 'function') throw new Error('fetch is unavailable');
    this.projectId = options.projectId;
    this.fetchImpl = fetchImpl.bind(globalThis);
    this.apiBase = (options.apiBase ?? '/api/projects').replace(/\/$/, '');
  }

  async load(): Promise<CadProjectLoadResult> {
    const response = await this.request(this.projectUrl(), { method: 'GET' });
    const payload = await response.json() as Record<string, unknown>;
    const project = payload.project as Record<string, unknown> | null;
    if (project?.id !== this.projectId || project.moduleKey !== 'cad') {
      throw new Error('Ответ ASA Lab не соответствует запрошенному проекту CAD');
    }
    const draft = this.readDraft(payload.draft, 'load');
    return {
      document: migrateCadDocument(draft.document),
      revision: draft.revision,
    };
  }

  async save(input: {
    document: CadDocument;
    baseRevision: number;
    mutationId: string;
  }): Promise<{ revision: number }> {
    if (!Number.isSafeInteger(input.baseRevision) || input.baseRevision < 0) {
      throw new Error('baseRevision must be a non-negative integer');
    }
    if (!isCadMutationId(input.mutationId)) throw new Error('mutationId must be a UUID v4');

    const { document, baseRevision, mutationId } = input;
    const body = JSON.stringify({ document, baseRevision, mutationId });
    const response = await this.request(`${this.projectUrl()}/draft`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
    const payload = await response.json() as Record<string, unknown>;
    const draft = this.readDraft(payload.draft, 'save');
    if (draft.revision <= baseRevision || !sameJsonValue(JSON.parse(body).document, draft.document)) {
      throw new Error('ASA Lab не подтвердил новую ревизию отправленного документа');
    }
    return { revision: draft.revision };
  }

  async saveSnapshot(input: {
    imageDataUrl: string;
    sourceRevision: number;
  }): Promise<void> {
    if (!Number.isSafeInteger(input.sourceRevision) || input.sourceRevision < 1) {
      throw new Error('sourceRevision must be a positive integer');
    }
    await this.request(`${this.projectUrl()}/snapshot`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  }

  private projectUrl(): string {
    return `${this.apiBase}/${encodeURIComponent(this.projectId)}`;
  }

  private async request(input: string, init: RequestInit): Promise<Response> {
    let response: Response;
    try {
      response = await this.fetchImpl(input, {
        ...init,
        credentials: 'same-origin',
        headers: {
          Accept: 'application/json',
          ...(init.headers ?? {}),
        },
      });
    } catch (error) {
      throw new CadHostNetworkError(error instanceof Error ? error.message : String(error));
    }

    if (response.ok) return response;

    let code: string | undefined;
    let message: string | undefined;
    try {
      const payload = await response.clone().json() as { error?: { code?: string; message?: string } };
      code = payload.error?.code;
      message = payload.error?.message;
    } catch {
      // Non-JSON failures are still represented by status below.
    }

    if (response.status === 409 && code === 'project_revision_conflict') {
      throw new AsaLabCadRevisionConflictError(message ?? 'Project revision conflict');
    }
    const fallbackMessage = response.statusText || 'ASA Lab request failed';
    throw new CadHostHttpError(response.status, code, message ?? fallbackMessage);
  }

  private readDraft(value: unknown, operation: string): DraftEnvelope {
    if (!value || typeof value !== 'object') throw new Error(`ASA Lab ${operation} response has no draft`);
    const draft = value as Record<string, unknown>;
    if (draft.projectId !== this.projectId) throw new Error('Черновик принадлежит другому проекту');
    if (!Number.isSafeInteger(draft.revision) || Number(draft.revision) < 0) {
      throw new Error(`ASA Lab ${operation} draft.revision is invalid`);
    }
    if (!('document' in draft)) throw new Error(`ASA Lab ${operation} draft.document is missing`);
    return { document: draft.document, revision: Number(draft.revision) };
  }
}

export class CadHostHttpError extends Error {
  override name: string = 'CadHostHttpError';
  constructor(
    readonly status: number,
    readonly code: string | undefined,
    message: string,
  ) {
    super(message);
  }
}

export class AsaLabCadRevisionConflictError extends CadHostHttpError {
  override name: string = 'AsaLabCadRevisionConflictError';
  constructor(message: string) {
    super(409, 'project_revision_conflict', message);
  }
}

export class CadHostNetworkError extends Error {
  override name: string = 'CadHostNetworkError';
  readonly code = 'CAD_HOST_NETWORK_ERROR';
}
