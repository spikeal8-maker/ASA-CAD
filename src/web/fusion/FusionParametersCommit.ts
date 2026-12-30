import type {FormulaEdit} from '../../contracts/dimensionExpressions';
import type { CadApplication } from '../../contracts/application';
import { serializeCadDocument, type CadDocument } from '../../contracts/document';
import type { CadDimensionId } from '../../contracts/ids';
import { parameterValueError } from './FusionParametersModel';

export interface ParameterCommitResult {
  ok: boolean;
  changed: boolean;
  error?: string;
  rolledBack?: boolean;
}

export interface ParameterBatchEdit {
  dimensionId: CadDimensionId;
  value: number;
}

export interface ParameterBatchResult {
  ok: boolean;
  /** Edits processed in order before any failure (including no-op edits already at the requested value). */
  applied: ParameterBatchEdit[];
  /** First edit rejected by validation, core or rebuild; later edits were not attempted. */
  failed?: { edit: ParameterBatchEdit; error: string };
}

/** Explicit partial-success message: validation is all-or-nothing, core failures keep already committed rows. */
export function parameterBatchError(applied: number, label: string, error: string): string {
  return applied > 0
    ? `Применено размеров: ${applied}, затем ошибка — ${label}: ${error}`
    : `${label}: ${error}`;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function rollbackCommittedEdit(
  app: CadApplication,
  beforeSnapshot: string,
  committedDocument: Readonly<CadDocument>,
  committedSnapshot: string,
): Promise<boolean> {
  const current = app.getDocument();
  if (current !== committedDocument || serializeCadDocument(current) !== committedSnapshot) return false;
  try {
    if (app.discardLastChange) await app.discardLastChange();
    else await app.undo();
  } catch {
    return false;
  }
  const restored = app.getDocument();
  return restored !== committedDocument && serializeCadDocument(restored) === beforeSnapshot;
}

/**
 * Applies one driving-dimension edit through the existing typed core command
 * and rebuilds the model in one history frame. A failed rebuild restores the
 * prior document and history before reporting the error.
 */
export async function commitParameterValue(
  app: CadApplication,
  dimensionId: CadDimensionId,
  value: number,
  formulas?:FormulaEdit[],
): Promise<ParameterCommitResult> {
  const before = app.getDocument();
  if (before.kind !== 'part') {
    return { ok: false, changed: false, error: 'Параметры доступны только для детали' };
  }
  const dimension = before.dimensions.find((item) => item.id === dimensionId);
  if (!dimension) return { ok: false, changed: false, error: 'Размер не найден в документе' };
  if (!dimension.driving) return { ok: false, changed: false, error: 'Размер не является управляющим' };
  const validation = parameterValueError(dimension.type, value);
  if (validation) return { ok: false, changed: false, error: validation };
  if (!formulas&&dimension.value === value) return { ok: true, changed: false };

  const beforeSnapshot = serializeCadDocument(before);
  let committedDocument: Readonly<CadDocument> | null = null;
  let committedSnapshot = '';
  try {
    const setValue = await app.execute({
      id: 'part.dimension.setValue',
      payload: { dimensionId, value, ...(formulas&&{formulas}) },
    });
    if (!setValue.ok || !setValue.changed) {
      return { ok: false, changed: false, error: setValue.error?.message ?? 'Не удалось изменить размер' };
    }
    committedDocument = app.getDocument();
    if (committedDocument.kind !== 'part') throw new Error('Документ перестал быть деталью');
    committedSnapshot = serializeCadDocument(committedDocument);
    const rebuild = await app.execute({ id: 'document.rebuild', payload: {} });
    if (!rebuild.ok) {
      const rolledBack = await rollbackCommittedEdit(app, beforeSnapshot, committedDocument, committedSnapshot);
      const message = rebuild.error?.message ?? 'Не удалось перестроить модель';
      return {
        ok: false, changed: false, rolledBack,
        error: message + (rolledBack ? '' : ' · откат не подтверждён'),
      };
    }
    return { ok: true, changed: true };
  } catch (error) {
    let message = errorMessage(error);
    let rolledBack = true;
    if (committedDocument) {
      rolledBack = await rollbackCommittedEdit(app, beforeSnapshot, committedDocument, committedSnapshot);
    } else {
      const now = app.getDocument();
      const snapshot = serializeCadDocument(now);
      if (now !== before || snapshot !== beforeSnapshot) {
        rolledBack = await rollbackCommittedEdit(app, beforeSnapshot, now, snapshot);
      }
    }
    return {
      ok: false, changed: false, rolledBack,
      error: message + (rolledBack ? '' : ' · откат не подтверждён'),
    };
  }
}

function batchEditValidationError(document: Readonly<CadDocument>, edit: ParameterBatchEdit): string | null {
  if (document.kind !== 'part') return 'Параметры доступны только для детали';
  const dimension = document.dimensions.find((item) => item.id === edit.dimensionId);
  if (!dimension) return 'Размер не найден в документе';
  if (!dimension.driving) return 'Размер не является управляющим';
  return parameterValueError(dimension.type, edit.value);
}

/**
 * Applies several parameter edits in order as separate core history frames.
 * Local validation is all-or-nothing: an invalid edit rejects the whole batch
 * before any mutation. A core/solver/rebuild failure stops the batch and keeps
 * rows already committed by the core (partial success); the failed row and all
 * later rows stay unapplied and are reported back to the dialog.
 */
export async function commitParameterValues(
  app: CadApplication,
  edits: readonly ParameterBatchEdit[],
): Promise<ParameterBatchResult> {
  const document = app.getDocument();
  for (const edit of edits) {
    const error = batchEditValidationError(document, edit);
    if (error) return { ok: false, applied: [], failed: { edit, error } };
  }
  const applied: ParameterBatchEdit[] = [];
  for (const edit of edits) {
    const result = await commitParameterValue(app, edit.dimensionId, edit.value);
    if (!result.ok) {
      return {
        ok: false, applied,
        failed: { edit, error: result.error ?? 'Не удалось изменить размер' },
      };
    }
    applied.push(edit);
  }
  return { ok: true, applied };
}

/** Formula-linked values commit in a single transaction. */
export async function commitTable(app:CadApplication,edits:ParameterBatchEdit[],
  formulas?:FormulaEdit[]):Promise<ParameterBatchResult>{
  if(!formulas||!edits.length)return commitParameterValues(app,edits);
  const edit=edits[0];
  const result=await commitParameterValue(app,edit.dimensionId,edit.value,formulas);
  return result.ok?{ok:true,applied:edits}:{ok:false,applied:[],failed:{edit,error:result.error??'Проверьте формулу'}};
}
