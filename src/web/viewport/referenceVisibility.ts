import type { CadPlaneName } from '../../contracts/commands';

type Guide = CadPlaneName | 'axes';
export type GuideGroup = Guide | 'planes' | 'origin';
const planes: Guide[] = ['XY', 'XZ', 'YZ'];
const origin: Guide[] = [...planes, 'axes'];
const group = (name: GuideGroup) => name === 'origin' ? origin : name === 'planes' ? planes : [name];

// Preferences belong to the current model view, not the CAD document.
// Rebuilds retain overrides. A sketch command temporarily reveals all guides.
let documentId: string | undefined;
let automatic = true;
let choosing = false;
let pickPlanes = true;
let overrides: Partial<Record<Guide, boolean>> = {};
export type ModelDisplay = 'wire' | 'shaded' | 'shadedEdges';
let display: ModelDisplay = 'shadedEdges';
const listeners = new Set<() => void>();
const redraws = new Set<() => void>();
export function redrawReferences() {
  // Both layers must finish applying preferences before the frame is drawn.
  listeners.forEach(listener => listener());
  redraws.forEach(render => render());
}

export function modelDisplay() { return display; }
export function setModelDisplay(value: ModelDisplay) {
  if (display === value) return;
  display = value;
  redrawReferences();
}

export function setReferenceContext(id: string | undefined, solid: boolean, picking: boolean) {
  if (documentId === id && automatic === !solid && choosing === picking) return;
  if (documentId !== id) {
    pickPlanes = true;
    display = 'shadedEdges';
    overrides = {};
  }
  documentId = id;
  automatic = !solid;
  choosing = picking;
  redrawReferences();
}

export function subscribeReferences(listener: () => void, redraw?: () => void) {
  listeners.add(listener);
  if (redraw) redraws.add(redraw);
  return () => {
    listeners.delete(listener);
    if (redraw) redraws.delete(redraw);
  };
}

export function guideVisible(name: Guide) {
  return choosing || (overrides[name] ?? automatic);
}

export function guidesShown(name: GuideGroup) {
  return group(name).every(guideVisible);
}

export function guidesHidden(name: GuideGroup) {
  return !group(name).some(guideVisible);
}

export function setGuides(name: GuideGroup, visible: boolean) {
  if (choosing) return;
  for (const key of group(name)) overrides[key] = visible;
  redrawReferences();
}

export function resetGuides() {
  overrides = {};
  redrawReferences();
}

// Selection and display are independent. A mandatory sketch picker always wins.
export function planesSelectable() { return choosing || pickPlanes; }
export function togglePlaneFilter() {
  if (choosing) return;
  pickPlanes = !pickPlanes;
  redrawReferences();
}

export function choosingPlane() { return choosing; }
