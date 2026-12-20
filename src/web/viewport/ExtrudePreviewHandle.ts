import type { PerspectiveCamera, Vector3 } from 'three';
import type { PreviewSpan } from './ExtrudePreviewGeometry';

type Three = typeof import('three');
type Axis = { x: number; y: number; dx: number; dy: number; zoom: number; w: number; dw: number };

/** Derivative of the projected axis, accounting for perspective and orthographic cameras. */
export function handleAxis(
  three: Three, camera: PerspectiveCamera, width: number, height: number, tip: Vector3, axis: Vector3,
): Axis | null {
  const matrix = new three.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const p = new three.Vector4(tip.x, tip.y, tip.z, 1).applyMatrix4(matrix);
  if (!(p.w > 0) || Math.abs(p.z) > p.w) return null;
  const v = new three.Vector4(axis.x, axis.y, axis.z, 0).applyMatrix4(matrix);
  const x = width * (.5 + .5 * p.x / p.w), y = height * (.5 - .5 * p.y / p.w);
  const du = width * .5 * (v.x - p.x * v.w / p.w) / p.w;
  const dv = -height * .5 * (v.y - p.y * v.w / p.w) / p.w;
  const zoom = Math.hypot(du, dv);
  const facing = Math.abs(camera.projectionMatrix.elements[5] * height * axis.length() / (2 * p.w));
  // When looking straight down the extrusion, dragging upwards still increases the height.
  if (zoom < Math.max(.0001, facing * .08)) {
    return { x, y, dx: 0, dy: -1, zoom: Math.max(facing, .0001), w: 1, dw: 0 };
  }
  return { x, y, dx: du / zoom, dy: dv / zoom, zoom, w: p.w, dw: v.w };
}

export function distanceDelta(axis: Axis, x: number, y: number) {
  const pixels = x * axis.dx + y * axis.dy;
  return pixels / Math.max(.05 * axis.zoom, axis.zoom - pixels * axis.dw / axis.w);
}

export function createExtrudeHandle(
  three: Three, canvas: HTMLCanvasElement, camera: PerspectiveCamera, change: (value: number) => void,
) {
  const host = canvas.parentElement!;
  const root = document.createElement('div');
  root.className = 'extrude-preview';
  root.hidden = true;
  const arrow = document.createElement('button');
  arrow.type = 'button';
  arrow.className = 'extrude-arrow';
  arrow.setAttribute('role', 'slider');
  arrow.setAttribute('aria-label', 'Изменить расстояние по нормали');
  arrow.setAttribute('aria-valuemin', '0.01');
  arrow.title = 'Перетащите для изменения расстояния';
  const badge = document.createElement('label');
  const input = document.createElement('input');
  input.type = 'text';
  input.inputMode = 'decimal';
  input.spellcheck = false;
  input.autocomplete = 'off';
  input.setAttribute('aria-label', 'Расстояние на модели, мм');
  const units = document.createElement('span');
  badge.append(input, units);
  root.append(arrow, badge);
  host.append(root);

  let span: PreviewSpan | null = null;
  let axis: Axis | null = null;
  let drag: { axis: Axis; x: number; y: number; initial: number; pointer: number } | null = null;
  const set = (distance: number) => change(Math.max(.01, Math.round(distance * 100) / 100));
  function stop(event: Event) { event.stopPropagation(); }
  root.onpointerdown = root.onpointerup = root.onpointermove = root.onclick = root.ondblclick = stop;
  root.oncontextmenu = event => { event.preventDefault(); event.stopPropagation(); };
  arrow.onpointerdown = event => {
    if (event.button !== 0 || !axis || !span || span.through || drag) return;
    event.preventDefault();
    arrow.setPointerCapture(event.pointerId);
    drag = { axis, x: event.clientX, y: event.clientY, initial: span.length, pointer: event.pointerId };
    arrow.focus({ preventScroll: true });
  };
  arrow.onpointermove = e => {
    if (!drag || e.pointerId !== drag.pointer) return;
    set(drag.initial + distanceDelta(drag.axis, e.clientX - drag.x, e.clientY - drag.y));
  };
  arrow.onlostpointercapture = () => { drag = null; };
  arrow.onpointercancel = () => { if (drag) change(drag.initial); drag = null; };
  arrow.onkeydown = e => {
    if (!span || span.through || !/^Arrow(Up|Down|Left|Right)$/.test(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    set(span.length + (/Up|Right/.test(e.key) ? 1 : -1) * (e.shiftKey ? 10 : e.altKey ? .1 : 1));
  };
  let editStart = 0;
  input.onfocus = () => { if (span) editStart = span.length; input.select(); };
  input.oninput = () => {
    const value = Number(input.value.trim().replace(',', '.'));
    input.setAttribute('aria-invalid', String(!(Number.isFinite(value) && value > 0)));
    change(Number.isFinite(value) ? value : NaN);
  };
  input.onblur = () => { if (span) input.value = String(span.length); };
  input.onkeydown = event => {
    event.stopPropagation();
    if (event.key === 'Escape') change(editStart);
    if (event.key === 'Enter' || event.key === 'Escape') { event.preventDefault(); input.blur(); }
  };
  return {
    dispose: () => root.remove(),
    sync(next: PreviewSpan | null) {
      span = next;
      if (!next) {
        root.hidden = input.getAttribute('aria-invalid') !== 'true';
        arrow.hidden = true;
        delete root.dataset.length;
        return;
      }
      input.removeAttribute('aria-invalid');
      root.dataset.operation = next.cut ? 'cut' : 'add';
      root.dataset.start = String(next.start);
      root.dataset.length = String(next.length);
      root.dataset.end = next.through ? 'through-all' : 'distance';
      input.hidden = arrow.hidden = next.through;
      units.textContent = next.through ? 'Через всё' : 'мм';
      arrow.setAttribute('aria-valuenow', String(next.length));
      if (document.activeElement !== input) input.value = String(next.length);
    },
    project(tip: Vector3, direction: Vector3) {
      if (!span) return;
      const width = canvas.clientWidth, height = canvas.clientHeight;
      axis = handleAxis(three, camera, width, height, tip, direction);
      if (!axis || width < 100 || height < 70) { root.hidden = true; return; }
      root.hidden = false;
      const { x, y, dx, dy } = axis;
      const up = height < 400 && dy < -.8 && y < 140;
      const down = dy > .8 && height - y < 94;
      const side = Math.abs(dx) > .5 && (dx < 0 ? x : width - x) < 146;
      // Along a lateral face there is often no room beyond the tip. Keep the drag target clear.
      const shift = side ? -Math.sign(dx) * 76 : up || down ? -70 : dx * 72;
      const left = Math.max(52, Math.min(width - 52, x + shift));
      const top = Math.max(24, Math.min(height - 24, up ? Math.max(76, y - 37) : y + dy * (side ? 78 : down ? 24 : 72)));
      arrow.style.transform = 'translate(' + (x - 19) + 'px,' + (y - 48) + 'px) rotate(' + Math.atan2(dx, -dy) + 'rad)';
      badge.style.transform = 'translate(' + left + 'px,' + top + 'px) translate(-50%,-50%)';
    },
  };
}
