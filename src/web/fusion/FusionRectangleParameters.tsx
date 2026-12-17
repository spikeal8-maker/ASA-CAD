import React, { useEffect, useRef, useState } from 'react';
import type { ParameterPanelProps } from '../ParameterPanelTypes';
import { focusCadEditor } from '../CadKeyboardHandler';
import { canonicalSketchRectangle } from '../viewport/SketchRectangleGeometry';

type RectangleField = 'width' | 'height';

function parseNumber(text: string): number | null {
  const trimmed = text.trim();
  if (!/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(trimmed)) return null;
  const value = Number(trimmed.replace(',', '.'));
  return Number.isFinite(value) ? value : null;
}

function formatNumber(value: number): string {
  return Number.isFinite(value) ? Number(value.toFixed(4)).toString() : '';
}

/** Presentation of the shared Rectangle draft; geometry and history stay in the core owner. */
export function useFusionRectanglePresentation(panel: ParameterPanelProps, frame: React.RefObject<HTMLElement>) {
  const [texts, setTexts] = useState<Record<RectangleField, string>>(() => ({
    width: formatNumber(panel.rectangleWidth),
    height: formatNumber(panel.rectangleHeight),
  }));
  const widthField = useRef<HTMLInputElement>(null);
  const heightField = useRef<HTMLInputElement>(null);
  const latest = useRef(panel);
  latest.current = panel;
  const pending = useRef(false);

  useEffect(() => {
    if (panel.activeCommand !== 'sketch.rectangle') return;
    setTexts({
      width: formatNumber(panel.rectangleWidth),
      height: formatNumber(panel.rectangleHeight),
    });
  }, [panel.activeCommand]);

  const draft = panel.rectangleDraft;
  const draftActive = Boolean(draft?.first);
  const geometry = draft?.first && draft.opposite
    ? canonicalSketchRectangle(draft.first, draft.opposite)
    : null;
  const width = parseNumber(texts.width);
  const height = parseNumber(texts.height);
  const invalidWidth = !(width !== null && width > 0);
  const invalidHeight = !(height !== null && height > 0);
  const error = draftActive
    ? (draft?.opposite && !geometry ? 'Ширина и высота прямоугольника должны быть больше нуля' : null)
    : (invalidWidth || invalidHeight ? 'Введите положительные ширину и высоту' : null);
  const valid = draftActive ? geometry !== null : error === null;
  const widthValue = draftActive ? (geometry ? formatNumber(geometry.width) : '0') : texts.width;
  const heightValue = draftActive ? (geometry ? formatNumber(geometry.height) : '0') : texts.height;
  const note = draftActive
    ? 'Укажите противоположный угол прямоугольника на плоскости эскиза.'
    : 'Задайте ширину и высоту или укажите два противоположных угла на плоскости эскиза.';

  const change = (field: RectangleField, value: string) => {
    if (draftActive) return;
    const next = { ...texts, [field]: value };
    setTexts(next);
    const parsed = parseNumber(value);
    if (parsed === null || !(parsed > 0)) return;
    const owner = latest.current;
    if (field === 'width') owner.setRectangleWidth(parsed);
    else owner.setRectangleHeight(parsed);
  };

  const submit = async () => {
    if (pending.current) return;
    const owner = latest.current;
    const first = owner.rectangleDraft?.first;
    if (first) {
      const opposite = owner.rectangleDraft?.opposite;
      if (!opposite || !canonicalSketchRectangle(first, opposite)) return;
      pending.current = true;
      try {
        focusCadEditor(widthField.current ?? frame.current);
        await owner.commitRectanglePreview?.();
      } finally {
        pending.current = false;
      }
      return;
    }
    const parsedWidth = parseNumber(texts.width);
    const parsedHeight = parseNumber(texts.height);
    if (parsedWidth === null || parsedHeight === null || !(parsedWidth > 0) || !(parsedHeight > 0)) return;
    pending.current = true;
    try {
      focusCadEditor(widthField.current ?? frame.current);
      if (owner.onRectanglePoint) {
        // One shared draft and one sketch.rectangle history entry, centered on the origin.
        await owner.onRectanglePoint([-parsedWidth / 2, -parsedHeight / 2]);
        await owner.onRectanglePoint([parsedWidth / 2, parsedHeight / 2]);
      } else {
        owner.setRectangleWidth(parsedWidth);
        owner.setRectangleHeight(parsedHeight);
        owner.onCreateRectangle();
      }
    } finally {
      pending.current = false;
    }
  };

  const cancel = () => {
    focusCadEditor(widthField.current ?? frame.current);
    latest.current.onCancel();
  };

  const enter = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') return;
    if (event.nativeEvent.isComposing) { event.stopPropagation(); return; }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    event.stopPropagation();
    void submit();
  };

  const content = <>
    <label className="live-param-row">
      <span>Ширина</span>
      <div>
        <input ref={widthField} type="text" inputMode="decimal" autoComplete="off" spellCheck={false}
          aria-label="Ширина" aria-invalid={!draftActive && invalidWidth}
          value={widthValue} readOnly={draftActive} disabled={false}
          data-rectangle-field="width" data-rectangle-draft={draftActive ? 'true' : 'false'}
          onFocus={event => { if (!draftActive) event.currentTarget.select(); }}
          onInput={event => change('width', event.currentTarget.value)}
          onKeyDown={enter} />
        <small>мм</small>
      </div>
    </label>
    <label className="live-param-row">
      <span>Высота</span>
      <div>
        <input ref={heightField} type="text" inputMode="decimal" autoComplete="off" spellCheck={false}
          aria-label="Высота" aria-invalid={!draftActive && invalidHeight}
          value={heightValue} readOnly={draftActive} disabled={false}
          data-rectangle-field="height" data-rectangle-draft={draftActive ? 'true' : 'false'}
          onFocus={event => { if (!draftActive) event.currentTarget.select(); }}
          onInput={event => change('height', event.currentTarget.value)}
          onKeyDown={enter} />
        <small>мм</small>
      </div>
    </label>
    {error ? <p role="alert" className="live-param-error">{error}</p>
      : <p className="live-param-note">{note}</p>}
  </>;

  return { content, submit, cancel, valid };
}
