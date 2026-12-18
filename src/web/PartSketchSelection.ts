import { useSyncExternalStore } from 'react';
import type { CadDocument, CadSketch } from '../contracts/document';
import type { CadSketchId } from '../contracts/ids';

/**
 * Finished-Sketch tree selection is presentation state keyed by document id.
 * It survives document mutations (the same documentId) so a chosen profile is
 * still selected for Extrude/Cut/Revolve, and it is cleared explicitly when an
 * edit session or a new Sketch command starts.
 */
const selectedByDocument = new Map<string, CadSketchId>();
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of [...listeners]) listener();
}

export function subscribePartSketchSelection(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function selectPartSketch(
  document: Readonly<Pick<CadDocument, 'documentId'>> | string | null | undefined,
  sketchId: CadSketchId | null,
): void {
  const documentId = typeof document === 'string' ? document : document?.documentId;
  if (!documentId) return;
  const current = selectedByDocument.get(documentId) ?? null;
  const next = sketchId ?? null;
  if (current === next) return;
  if (next) selectedByDocument.set(documentId, next);
  else selectedByDocument.delete(documentId);
  notify();
}

export function clearPartSketchSelection(
  documentOrId: Readonly<Pick<CadDocument, 'documentId'>> | string | null | undefined,
): void {
  const documentId = typeof documentOrId === 'string' ? documentOrId : documentOrId?.documentId;
  if (documentId) selectPartSketch(documentId, null);
}

export function clearAllPartSketchSelections(): void {
  if (selectedByDocument.size === 0) return;
  selectedByDocument.clear();
  notify();
}

export function getSelectedPartSketchId(
  document: Readonly<Pick<CadDocument, 'documentId'>> | null | undefined,
): CadSketchId | null {
  return document ? selectedByDocument.get(document.documentId) ?? null : null;
}

/** Resolves the stored selection only while that Sketch still exists in this Part. */
export function resolveSelectedPartSketch(
  document: Readonly<CadDocument> | null | undefined,
): Readonly<CadSketch> | null {
  if (!document || document.kind !== 'part') return null;
  const id = selectedByDocument.get(document.documentId);
  return id ? document.sketches.find((sketch) => sketch.id === id) ?? null : null;
}

export function resolveSelectedPartSketchId(
  document: Readonly<CadDocument> | null | undefined,
): CadSketchId | null {
  return resolveSelectedPartSketch(document)?.id ?? null;
}

/** Active editing always wins; otherwise a still-valid stored Sketch, then the fallback. */
export function resolveEffectivePartSketch(
  document: Readonly<CadDocument> | null | undefined,
  activeSketchId: CadSketchId | null | undefined,
  fallback: Readonly<CadSketch> | null | undefined,
): Readonly<CadSketch> | null {
  if (activeSketchId) return fallback ?? null;
  return resolveSelectedPartSketch(document) ?? fallback ?? null;
}

export function useSelectedPartSketchId(
  document: Readonly<CadDocument> | null | undefined,
): CadSketchId | null {
  const id = useSyncExternalStore(
    subscribePartSketchSelection,
    () => getSelectedPartSketchId(document),
    () => getSelectedPartSketchId(document),
  );
  return id && document?.kind === 'part' && document.sketches.some((sketch) => sketch.id === id) ? id : null;
}
