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

/** Check the complete wire envelope before publishing an assembly edit.
 * Reserve the longest possible revision and the editor metadata added on Save. */
export function checkAssemblyDraftSize(document:Extract<CadDocument,{kind:'assembly'}>) {
  draftMediaType(JSON.stringify({
    document:{...document,metadata:{...document.metadata,cadEditor:'kompas'}},
    baseRevision:Number.MAX_SAFE_INTEGER,mutationId:'00000000-0000-4000-8000-000000000000',
  }));
}

// Project Core keeps its normal 1 MiB JSON limit. Only CAD draft writes
// have a larger parser. Count the entire UTF-8 envelope, including Cyrillic.
function draftMediaType(body: string) {
  const mib = 1024 * 1024;
  if (body.length * 3 <= mib) return 'application/json';
  const bytes = new TextEncoder().encode(body).length;
  if (bytes > 8 * mib) {
    throw new CadHostHttpError(413, 'cad_draft_too_large',
      'Проект превышает лимит ASA Lab в 8 МиБ. Изменения не сохранены на сервере.');
  }
  return bytes > mib ? 'application/vnd.asa.cad-draft+json' : 'application/json';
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
    if (typeof draft.document === 'string') draft.document = JSON.parse(draft.document);
    const document = migrateCadDocument(draft.document);
    const source = draft.document as { schemaVersion: number };
    return {
      document,
      revision: draft.revision,
      ...(source.schemaVersion !== document.schemaVersion ? {requiresExplicitSave: true} : {}),
      ...(typeof project.title === 'string' && project.title && project.title !== document.title
        ? {projectTitle: project.title} : {}),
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
      headers: { 'Content-Type': draftMediaType(body) },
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
    const body = JSON.stringify(input);
    await this.request(`${this.projectUrl()}/snapshot`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      // Best effort for a small card image when returning to the portal.
      keepalive: body.length < 60 * 1024,
      body,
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
        redirect: 'error',
        cache: 'no-store',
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
    throw CadHostHttpError.fromResponse(response, message ?? fallbackMessage, code);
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
  static fromResponse(response: Response, message: string, code?: string) {
    const delay = response.headers.get('Retry-After')?.trim() ?? '';
    const retryAt = /^\d+$/.test(delay) ? Date.now() + Number(delay) * 1000 : Date.parse(delay);
    return new CadHostHttpError(response.status, code, message, Number.isFinite(retryAt) ? retryAt : undefined);
  }
  constructor(
    readonly status: number,
    readonly code: string | undefined,
    message: string,
    readonly retryAt?: number,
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
