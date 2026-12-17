import React, { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import type { CadPoint2 } from '../../contracts/document';
import type { SketchDisplayFrame } from '../viewport/SketchViewportGeometry';
import { liveLineInteraction } from './LiveLineInteraction';
import type { LiveLineNumericField } from './LiveLineInteraction';
import { lineOverlayPosition, placeLineControl, snapNames, type LineInputBox } from './LiveLineLayout';
import { navigation } from './navigation';
import { sketchInverseReady } from './SketchPointerMapping';
import { useSketchCameraPresentationValue } from './useSketchCameraPresentation';
import { projectSketchPoint } from './SketchScreenGeometry';
export { acceptLiveLine, focusLineStage, handleLiveLineKey } from './LiveLineKeyboard';

const EPSILON = 1e-6;

interface Props {
  frame: SketchDisplayFrame;
  size: { width: number; height: number };
  focusStage(): void;
}

export function LiveLineInput({ frame, size, focusStage }: Props) {
  const state = useSyncExternalStore(liveLineInteraction.subscribe, liveLineInteraction.getSnapshot);
  const lengthRef = useRef<HTMLInputElement>(null), angleRef = useRef<HTMLInputElement>(null);
  const focusedInputs = useRef(new WeakSet<HTMLInputElement>());
  const stageFocus = useRef(focusStage);
  stageFocus.current = focusStage;
  useEffect(() => () => stageFocus.current(), []);
  const visible = state.active && !!state.from && !!state.to
    && (state.length > EPSILON || state.lengthEdited || state.angleEdited);
  useEffect(() => {
    if (!visible || state.committing || state.focusedField) return;
    liveLineInteraction.focusNumeric('length');
  }, [visible, state.committing, state.focusedField]);
  useLayoutEffect(() => {
    if (!visible || state.committing || !state.focusedField) return;
    const input = state.focusedField === 'length' ? lengthRef.current : angleRef.current;
    if (!input) return;
    const firstFocus = !focusedInputs.current.has(input);
    focusedInputs.current.add(input);
    if (document.activeElement === input) return;
    input.focus({ preventScroll: true });
    const edited = state.focusedField === 'length' ? state.lengthEdited : state.angleEdited;
    // The first key can create this input. Keep that key; later Tab visits
    // still select the complete measurement for replacement.
    if (firstFocus && edited) input.setSelectionRange(input.value.length, input.value.length);
    else input.select();
  }, [visible, state.committing, state.focusedField, state.lengthEdited, state.angleEdited]);
  // A06A: anchors follow the actual camera affine. In camera mode an invalid or
  // stale camera renders no anchors at all (the draft and cancel/recover remain).
  const presentation = useSketchCameraPresentationValue();
  const camera = presentation.mode === 'camera' && presentation.ready
    && sketchInverseReady(presentation.mapping, navigation.cameraSnapshot(), presentation.normal)
    ? presentation : null;
  if (!state.active) return null;
  const project = camera
    ? (point: CadPoint2) => projectSketchPoint(camera, point)
    : presentation.mode === 'legacy'
      ? (point: CadPoint2) => ({
          x: (point[0] - frame.minX) / frame.width * size.width,
          y: (-point[1] - frame.minY) / frame.height * size.height,
        })
      : null;
  if (!project) {
    return <div className="live-line-input" data-testid="fusion-line-dynamic-input"
      data-line-phase={state.phase} data-line-committing={String(state.committing)}
      data-length-locked={String(state.lengthLocked)} data-angle-locked={String(state.angleLocked)}
      data-input-valid={String(state.numericTextValid)} data-angle-mode={state.angleMode} data-angle-driving="false" />;
  }
  const start = project(state.from ?? [0, 0]), end = project(state.to ?? state.from ?? [0, 0]);
  const protectedPoints = [{ ...start, margin: 18 }, { ...end, margin: 18 }];
  if (state.pointerPoint) protectedPoints.push({ ...project(state.pointerPoint), margin: 0 });
  const dx = end.x - start.x, dy = end.y - start.y, screenLength = Math.hypot(dx, dy) || 1;
  const nx = dy / screenLength, ny = -dx / screenLength;
  const lengthAt = { x: (start.x + end.x) / 2 + nx * 53, y: (start.y + end.y) / 2 + ny * 53 };
  const angleAt = { x: end.x + (dx >= 0 ? 110 : -110), y: (start.y + end.y) / 2 + 26 };
  const position = (at: { x: number; y: number }, width = 152) => lineOverlayPosition(size, at, width);
  const presentBox = (box: LineInputBox | null): box is LineInputBox => box !== null;
  const lengthBox = placeLineControl(size, lengthAt, 152, protectedPoints, [], start, end);
  const angleBox = placeLineControl(size, angleAt, 152, protectedPoints, [lengthBox].filter(presentBox), start, end);
  const finishBox = placeLineControl(size, { x: start.x + 28, y: start.y + 42 }, 28,
    protectedPoints, [lengthBox, angleBox].filter(presentBox), start, end);
  const numericInput = (field: LiveLineNumericField, at: LineInputBox | null) => {
    if (!at) return null;
    const length = field === 'length';
    const locked = length ? state.lengthLocked : state.angleLocked;
    const valid = length ? state.lengthValid : state.angleValid;
    const title = length ? 'Длина отрезка, мм. Tab — перейти к углу.'
      : state.angleMode === 'chain-interior'
        ? 'Внутренний угол к предыдущему отрезку. Задаёт геометрию при создании; сохраняемый размер этого угла пока недоступен.'
        : 'Угол построения, градусы. Фиксирует направление при создании; параметрический размер к оси пока недоступен.';
    return <label className={'live-line-value' + (locked ? ' locked' : '')} style={at} title={title}>
      <input ref={length ? lengthRef : angleRef} type="text" inputMode="decimal" autoComplete="off" spellCheck={false}
        aria-label={length ? 'Длина отрезка' : 'Угол построения'} aria-invalid={!valid}
        data-testid={length ? 'fusion-line-length-input' : 'fusion-line-angle-input'} data-line-numeric-field={field}
        value={length ? state.lengthText : state.angleText} disabled={state.committing}
        onFocus={() => liveLineInteraction.focusNumeric(field)}
        onChange={event => liveLineInteraction.setNumeric(field, event.target.value)} />
      <span aria-hidden="true">{length ? 'мм' : '°'}</span>
      <button type="button" className="live-line-lock" aria-pressed={locked}
        aria-label={(locked ? 'Освободить ' : 'Зафиксировать ') + (length ? 'длину' : 'направление при создании')}
        title={locked ? 'Снять фиксацию ввода' : title} disabled={state.committing}
        onPointerDown={event => event.preventDefault()}
        onClick={() => locked ? liveLineInteraction.unlockNumeric(field) : liveLineInteraction.lockNumeric(field)}>
        <svg width="13" height="15" viewBox="0 0 13 15" aria-hidden="true">
          <rect x="3" y="7" width="8" height="7" rx="1" fill={locked ? '#d5a400' : 'none'} stroke="currentColor" />
          <path d={locked ? 'M5 7V4a2 2 0 0 1 4 0v3' : 'M5 7V4a2 2 0 0 1 4 0'} fill="none" stroke="currentColor" />
        </svg>
      </button>
    </label>;
  };
  return <div className="live-line-input" data-testid="fusion-line-dynamic-input"
    data-line-phase={state.phase} data-line-committing={String(state.committing)}
    data-length-locked={String(state.lengthLocked)} data-angle-locked={String(state.angleLocked)}
    data-input-valid={String(state.numericTextValid)} data-angle-mode={state.angleMode} data-angle-driving="false">
    {visible && <>
      <svg className="live-line-measure" width={size.width} height={size.height} aria-hidden="true">
        <path d={`M ${start.x} ${start.y} L ${start.x + nx * 70} ${start.y + ny * 70}
          M ${end.x} ${end.y} L ${end.x + nx * 70} ${end.y + ny * 70}
          M ${start.x + nx * 53} ${start.y + ny * 53} L ${end.x + nx * 53} ${end.y + ny * 53}`} />
      </svg>
      {numericInput('length', lengthBox)}
      {numericInput('angle', angleBox)}
      {state.snap && <span className="live-line-snap" data-testid="fusion-line-snap" data-snap-kind={state.snap.kind}
        data-snap-entity-id={state.snap.ref?.entityId ?? state.snap.sourceEntityId ?? ''}
        style={position({ x: end.x + 72, y: end.y + 44 }, 180)}>{snapNames[state.snap.kind]}</span>}
    </>}
    {!!state.from && state.chainSegmentIds.length > 0 && finishBox && <button type="button" className="live-line-finish"
      data-testid="fusion-line-finish-chain" aria-label="Завершить цепочку" title="Завершить цепочку; продолжить новый отрезок"
      style={finishBox} disabled={state.committing}
      onClick={() => { liveLineInteraction.finishChain(); focusStage(); }}>
      <svg width="25" height="25" viewBox="0 0 25 25" aria-hidden="true"><circle cx="12.5" cy="12.5" r="10" /><path d="m7 12 4 4 7-8" /></svg>
    </button>}
    {state.error && <span className="live-line-error" role="status" style={position({ x: end.x, y: end.y + 76 }, 290)}>{state.error}</span>}
  </div>;
}
