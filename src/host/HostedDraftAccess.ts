import type { CadProjectLoadResult } from '../contracts/application';
import type { CadRecoveryRecord } from './CadRecoveryStore';
import { sameJsonValue } from './sameJsonValue';
import { CadHostHttpError } from './AsaLabCadProjectHost';

type Actor = { authenticated?: boolean; student?: { seatId?: string }; user?: { id?: string } };

// Project Core gives the seat cookie priority, including when an account is
// also signed in. Project read access by itself does not identify the author.
export async function asaLabDraftActor(request: typeof fetch = globalThis.fetch): Promise<string> {
  const read = async (path: string): Promise<Actor> => {
    const response = await request(path, { credentials: 'same-origin', cache: 'no-store', redirect: 'error' });
    if (!response.ok) throw CadHostHttpError.fromResponse(response, 'Не удалось проверить сеанс ASA Lab.');
    return response.json();
  };
  const seat = await read('/api/class-join/me');
  if (seat.authenticated === true && typeof seat.student?.seatId === 'string' && seat.student.seatId) {
    return 'seat:' + seat.student.seatId;
  }
  if (seat.authenticated === false) {
    const account = await read('/api/auth/me');
    if (account.authenticated === true && typeof account.user?.id === 'string' && account.user.id) {
      return 'account:' + account.user.id;
    }
  }
  throw new Error('Войдите в ASA Lab и снова откройте проект.');
}

export interface HostedConflict {
  record: CadRecoveryRecord;
  remote: CadProjectLoadResult;
}

export function hostedConflict(remote: CadProjectLoadResult, record: CadRecoveryRecord | null): HostedConflict | null {
  return record && record.baseRevision <= remote.revision &&
    record.document.documentId === remote.document.documentId &&
    (record.baseRevision === remote.revision || !sameJsonValue(record.document, remote.document))
    ? { record, remote } : null;
}

/** One editor instance stays bound to its first verified actor. No session tokens are stored. */
export class HostedDraftAccess {
  private bound?: string;
  constructor(private readonly actor: () => Promise<string> = asaLabDraftActor) {}

  async verify(projectKey: string): Promise<string> {
    const actor = await this.actor();
    const key = 'asa-cad-hosted:' + JSON.stringify([actor, projectKey]);
    if (!actor || (this.bound && this.bound !== key)) {
      throw new Error('Пользователь ASA Lab сменился. Откройте проект заново.');
    }
    this.bound = key;
    return key;
  }
}
