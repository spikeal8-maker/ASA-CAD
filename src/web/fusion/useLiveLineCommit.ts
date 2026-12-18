import { useCallback } from 'react';
import type { CadCommand, CadCommandId } from '../../contracts/commands';
import type { CadPoint2, CadSketchLineEntity } from '../../contracts/document';
import type { CadSketchEntityId } from '../../contracts/ids';
import { isSketchMutationReady } from '../SketchMutationReadiness';
import { createLiveLineSnapshot, resolveLiveLineCommit, type LiveLineCommit } from './LiveLineInteraction';
import type { LiveLineCommitOwner, LiveLineFlight } from './LiveLineToolTypes';
import {
  collectLineRelations, lineCommandPayload, lineDocumentSnapshot, rollbackLineCommit, solveLineGeometry,
} from './LiveLineCommitGuard';
import {
  MIN_LINE_LENGTH, POINT_TOLERANCE, withGeometry, numericError, finitePoint,
  distance, findLine, copyPoint, matchingSnap, endpointReference, parseNumeric,
  normalizeDegrees, sketchFingerprint,
} from './LiveLineGeometry';

/** Existing commands own every persisted change; their Undo frames remain separate. */
export function useLiveLineCommit(owner: LiveLineCommitOwner) {
  const { optionsRef, mounted, epoch, flight, pointerContext, rawPointer, state, publish, clear } = owner;
  return useCallback(async (requested: CadPoint2): Promise<boolean> => {
    const current = state.current;
    const currentOptions = optionsRef.current;
    const { app, sketchId } = currentOptions;
    if (!currentOptions.active || !current.active || !sketchId || !current.from || flight.current || !finitePoint(requested)) return false;
    // A05 v2 preflight: an unready/unaligned camera rejects before flight state
    // and the first app.execute; the draft and history stay untouched.
    if (!isSketchMutationReady(currentOptions.app.getDocument().documentId, sketchId)) {
      currentOptions.setNotice('Камера не готова: ввод координат заблокирован');
      return false;
    }
    const prepared = withGeometry(current, requested);
    const validationError = numericError(prepared);
    if (validationError || !prepared.to || !finitePoint(prepared.to) || !Number.isFinite(prepared.length)
      || distance(current.from, prepared.to) <= MIN_LINE_LENGTH) {
      const error = validationError ?? (!prepared.to || !finitePoint(prepared.to) || !Number.isFinite(prepared.length)
        ? 'Координаты и длина должны быть конечными числами' : 'Конечная точка должна отличаться от начальной');
      publish({ ...prepared, error });
      currentOptions.setNotice(error);
      return false;
    }
    const document = app.getDocument();
    const sketch = document.kind === 'part' ? document.sketches.find(item => item.id === sketchId) : null;
    if (!sketch || (current.fromReference && !findLine(app, sketchId, current.fromReference.entityId))) {
      clear('AWAITING_START', true);
      currentOptions.setNotice('Начальная геометрия изменена. Укажите начальную точку заново');
      return false;
    }
    const from = copyPoint(current.from);
    const to = copyPoint(prepared.to);
    const snap = matchingSnap(pointerContext.current, requested, to);
    const closed = current.chainSegmentIds.length >= 2 && current.chainStart !== null
      && distance(to, current.chainStart) <= POINT_TOLERANCE;
    const endReference = closed ? current.chainStartReference : endpointReference(snap);
    if (endReference && !findLine(app, sketchId, endReference.entityId)) {
      const error = 'Точка привязки больше не существует';
      publish({ ...prepared, error, snap: null });
      currentOptions.setNotice(error);
      return false;
    }
    // One shared sketch.line command owns the line and every relation it implies,
    // so each accepted segment is exactly one Undo frame.
    const payload = lineCommandPayload({ sketchId, current, from, to, snap, endReference });
    const beforeConstraintIds = new Set(sketch.constraintIds);
    const beforeDimensionIds = new Set(sketch.dimensionIds);
    // Synchronous ref ownership prevents two clicks/Enter events before rerender.
    const pending: LiveLineFlight = { epoch: epoch.current, app, document };
    flight.current = pending;
    publish({ ...prepared, snap, committing: true, phase: closed ? 'CLOSING_CHAIN' : 'COMMITTING_SEGMENT', error: null });
    const commands: CadCommandId[] = [];
    const createdIds: string[] = [];
    const coincidentIds: string[] = [];
    let undoFrames = 0;
    let entityId: CadSketchEntityId | null = null;
    let orientationConstraintId: string | null = null;
    let lengthDimensionId: string | null = null;
    let committedSnapshot: string | null = null;
    let resolvedFrom = from;
    let resolvedTo = to;
    const inputAngleDegrees = current.angleEdited || current.angleLocked
      ? parseNumeric(current.angleText) : null;
    const coordinateAngleDegrees = inputAngleDegrees === null ? null
      : normalizeDegrees(Math.atan2(to[1] - from[1], to[0] - from[0]) * 180 / Math.PI);
    const sameSession = () => mounted.current && epoch.current === pending.epoch
      && optionsRef.current.app === app && optionsRef.current.sketchId === sketchId
      && optionsRef.current.active && state.current.active;
    const describeCommit = (completed: boolean, error: string | null): LiveLineCommit => ({
      entityId, from: resolvedFrom, to: resolvedTo, closed, completed, createdIds: [...createdIds],
      commands: [...commands], undoFrames, coincidentIds: [...coincidentIds],
      orientationConstraintId, lengthDimensionId, inputAngleDegrees,
      angleMode: current.angleMode, coordinateAngleDegrees, angleDriving: false, error,
    });
    const execute = async (command: CadCommand) => {
      // Undo/Open replace the actual document object. Never attach queued refs
      // to a replacement document. Exit/reset alone does not abort accepted intent.
      if (app.getDocument() !== document) throw new Error('Документ изменён; оставшиеся команды сегмента не выполнены');
      commands.push(command.id);
      const result = await app.execute(command);
      if (result.changed) undoFrames += 1;
      if (result.createdIds) createdIds.push(...result.createdIds);
      if (!result.ok) throw new Error(result.error?.message ?? 'Команда ' + command.id + ' не выполнена');
      if (app.getDocument() !== document) throw new Error('Документ изменён во время команды; сегмент не подтверждён');
      return result;
    };
    try {
      const lineResult = await execute({ id: 'sketch.line', payload });
      const lineIds = new Set<string>(lineResult.createdIds ?? []);
      const created = sketch.entities.find((item): item is CadSketchLineEntity => item.type === 'line' && lineIds.has(item.id));
      if (!created) throw new Error('Команда линии не вернула идентификатор созданного отрезка');
      const lineId = created.id;
      entityId = lineId;
      const relations = collectLineRelations(document, sketch, beforeConstraintIds, beforeDimensionIds);
      coincidentIds.push(...relations.coincidentIds);
      orientationConstraintId = relations.orientationConstraintId;
      lengthDimensionId = relations.lengthDimensionId;
      if (app.getDocument() !== document) throw new Error('Документ изменён; завершение сегмента отменено');
      const expectedGeometry = sketchFingerprint(document, sketchId);
      committedSnapshot = lineDocumentSnapshot(document);
      const solved = await resolveLiveLineCommit(sketchId);
      if (app.getDocument() !== document || sketchFingerprint(app.getDocument(), sketchId) !== expectedGeometry) {
        throw new Error('Эскиз изменён во время решения; продолжение цепочки отменено');
      }
      const firstId = current.chainSegmentIds[0] ?? lineId;
      const solvedLine = solveLineGeometry(solved, sketchId, lineId, firstId);
      resolvedFrom = solvedLine.from;
      resolvedTo = solvedLine.to;
      const lastCommit = describeCommit(true, null);
      const canContinue = sameSession();
      if (canContinue) {
        pointerContext.current = null;
        rawPointer.current = closed ? null : copyPoint(requested);
        const next = createLiveLineSnapshot(true, sketchId);
        publish(closed ? { ...next, committing: true, lastCommit } : {
          ...next, phase: 'CONTINUING_CHAIN', committing: true,
          from: copyPoint(resolvedTo), to: copyPoint(resolvedTo), pointerPoint: copyPoint(requested),
          fromReference: { entityId, point: 'b' },
          chainStart: copyPoint(solvedLine.firstFrom),
          chainStartReference: current.chainStartReference ?? { entityId: lineId, point: 'a' },
          chainSegmentIds: [...current.chainSegmentIds, entityId],
          previousSegmentFrom: copyPoint(resolvedFrom), angleMode: 'chain-interior',
          angleDegrees: 180, lengthText: '0', angleText: '180', lastCommit,
        });
        currentOptions.setNotice(closed
          ? 'Контур замкнут. Укажите начальную точку новой цепочки'
          : coordinateAngleDegrees === null
            ? 'Отрезок создан. Укажите следующую точку'
            : current.angleMode === 'chain-interior'
              ? 'Отрезок создан. Внутренний угол задан координатами; угловой размер не создан'
              : 'Отрезок создан. Угол задан координатами; абсолютный угловой размер недоступен');
      } else if (optionsRef.current.app === app && optionsRef.current.sketchId === sketchId) {
        publish({ ...state.current, lastCommit });
      }
      return canContinue;
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : String(cause);
      const rolledBack = !!entityId && committedSnapshot !== null
        && await rollbackLineCommit(app, document, committedSnapshot);
      if (rolledBack) {
        entityId = null;
        createdIds.length = 0;
        coincidentIds.length = 0;
        orientationConstraintId = null;
        lengthDimensionId = null;
        undoFrames = 0;
        commands.length = 0;
      }
      const error = rolledBack ? 'Отрезок не создан: ' + detail
        : entityId && app.getDocument() === document
          ? 'Отрезок создан, но часть ограничений не выполнена: ' + detail : detail;
      const lastCommit = describeCommit(false, error);
      if (sameSession()) {
        if (entityId) {
          // Never leave a failed partial commit as a retryable duplicate preview.
          epoch.current += 1;
          pointerContext.current = null;
          rawPointer.current = null;
          publish({ ...createLiveLineSnapshot(true, sketchId), committing: true, error, lastCommit });
        } else {
          publish({ ...prepared, committing: true, phase: 'PREVIEW_SEGMENT', error, lastCommit });
        }
      } else if (optionsRef.current.app === app && optionsRef.current.sketchId === sketchId) {
        publish({ ...state.current, error, lastCommit });
      }
      if (optionsRef.current.app === app) optionsRef.current.setNotice(error);
      return false;
    } finally {
      if (flight.current === pending) {
        flight.current = null;
        publish({ ...state.current, committing: false });
      }
    }
  }, [clear, publish]);

}
