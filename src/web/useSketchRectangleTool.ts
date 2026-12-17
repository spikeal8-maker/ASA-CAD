import { useCallback, useEffect, useRef, useState } from 'react';
import type { CadApplication } from '../contracts/application';
import type { CadPoint2 } from '../contracts/document';
import type { CadSketchId } from '../contracts/ids';
import { canonicalSketchRectangle } from './viewport/SketchRectangleGeometry';

export interface SketchRectangleDraft {
  first: CadPoint2 | null;
  opposite: CadPoint2 | null;
  hover: CadPoint2 | null;
}

export interface UseSketchRectangleToolOptions {
  app: CadApplication;
  sketchId: CadSketchId | null;
  active: boolean;
  setNotice(message: string): void;
  onCommitted(width: number, height: number): void;
}

const EMPTY_DRAFT: SketchRectangleDraft = {
  first: null,
  opposite: null,
  hover: null,
};

/**
 * Transient M3 direct Rectangle owner.
 *
 * Direct interaction is first corner -> opposite corner. The draft/ghost never
 * mutates CadDocument. The second accepted point canonicalizes arbitrary drag
 * direction into origin + positive width/height and commits exactly one
 * `sketch.rectangle` CadApplication history mutation.
 *
 * Numeric Width/Height Rectangle uses the same typed command and this same
 * draft owner: the Fusion panel submits two corner points for one
 * `sketch.rectangle` history entry rather than a second geometry engine.
 */
export function useSketchRectangleTool(options: UseSketchRectangleToolOptions) {
  const { app, sketchId, active, setNotice, onCommitted } = options;
  const [draft, setDraft] = useState<SketchRectangleDraft>(EMPTY_DRAFT);
  const [committing, setCommitting] = useState(false);
  // Refs keep sequential pointer/numeric calls in one event on the same draft.
  const draftRef = useRef<SketchRectangleDraft>(EMPTY_DRAFT);
  const committingRef = useRef(false);
  const publishDraft = useCallback((next: SketchRectangleDraft) => {
    draftRef.current = next;
    setDraft(next);
  }, []);

  useEffect(() => {
    if (!active) {
      draftRef.current = EMPTY_DRAFT;
      committingRef.current = false;
      setDraft(EMPTY_DRAFT);
      setCommitting(false);
    }
  }, [active, sketchId]);

  const reset = useCallback(() => {
    draftRef.current = EMPTY_DRAFT;
    committingRef.current = false;
    setDraft(EMPTY_DRAFT);
    setCommitting(false);
  }, []);

  const move = useCallback((point: CadPoint2) => {
    const current = draftRef.current;
    if (!active || !current.first || committingRef.current) return;
    publishDraft({ ...current, opposite: point, hover: point });
  }, [active, publishDraft]);

  const commit = useCallback(async (opposite: CadPoint2) => {
    const first = draftRef.current.first;
    if (!active || !sketchId || !first || committingRef.current) return false;
    const geometry = canonicalSketchRectangle(first, opposite);
    if (!geometry) {
      setNotice('Ширина и высота прямоугольника должны быть больше нуля');
      return false;
    }

    committingRef.current = true;
    setCommitting(true);
    try {
      const result = await app.execute({
        id: 'sketch.rectangle',
        payload: {
          sketchId,
          origin: geometry.origin,
          width: geometry.width,
          height: geometry.height,
        },
      });
      if (!result.ok) {
        publishDraft(EMPTY_DRAFT);
        setNotice(result.error?.message ?? 'Не удалось создать прямоугольник');
        return false;
      }

      publishDraft(EMPTY_DRAFT);
      setNotice(`Прямоугольник ${formatLength(geometry.width)}×${formatLength(geometry.height)} мм создан`);
      onCommitted(geometry.width, geometry.height);
      return true;
    } catch (error) {
      publishDraft(EMPTY_DRAFT);
      setNotice(error instanceof Error ? error.message : 'Не удалось создать прямоугольник');
      return false;
    } finally {
      committingRef.current = false;
      setCommitting(false);
    }
  }, [active, app, onCommitted, publishDraft, setNotice, sketchId]);

  const point = useCallback(async (value: CadPoint2) => {
    if (!active || committingRef.current) return;
    if (!draftRef.current.first) {
      publishDraft({ first: value, opposite: null, hover: value });
      setNotice('Укажите противоположный угол прямоугольника');
      return;
    }
    await commit(value);
  }, [active, commit, publishDraft, setNotice]);

  const commitPreview = useCallback(async () => {
    const opposite = draftRef.current.opposite;
    if (!opposite) return false;
    return commit(opposite);
  }, [commit]);

  return {
    draft,
    committing,
    move,
    point,
    reset,
    commitPreview,
  };
}

function formatLength(value: number): string {
  return value.toFixed(1).replace(/\.0$/, '');
}
