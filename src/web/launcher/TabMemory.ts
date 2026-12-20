import { useEditorMode } from '../EditorMode';
import { LocalEditorContext } from './LocalEditorContext';
import { createContext, useMemo, useState, useEffect, useContext } from 'react';
import { sameJsonValue } from '../../host/sameJsonValue';
import type { CadDocument } from '../../contracts/document';
import type { CadApplicationImpl } from '../../application/CadApplicationImpl';
import type { StoredViewportPose } from '../viewport/ViewportProjection';

type Frame = {
  revision: number;
  snapshot: string;
  history: ReturnType<CadApplicationImpl['tabHistory']>;
  pose: StoredViewportPose | null;
};

// No apps, renderers or listeners in inactive tabs. A changed drawing link,
// external save or explicit discard must never reapply stale undo frames.
class TabMemory {
  private inactive = new Map<string, Frame>();

  leave(id: string, revision: number, app: CadApplicationImpl, pose: StoredViewportPose | null) {
    this.inactive.delete(id);
    const history = app.tabHistory();
    if (!pose && !history.undo.length && !history.redo.length) return;
    // Compare the persisted representation, not optional properties that
    // structuredClone retains but JSON omits (e.g. layer on a new segment).
    const snapshot = JSON.stringify(app.getDocument());
    this.inactive.set(id, { revision, snapshot, history, pose });
    for (const key of this.inactive.keys()) {
      if (this.inactive.size <= 6) break;
      this.inactive.delete(key);
    }
  }

  take(id: string, revision: number | null, document: CadDocument) {
    const entry = this.inactive.get(id);
    this.inactive.delete(id);
    if (!entry || entry.revision !== revision) return;
    const loaded = JSON.stringify(document);
    if (entry.snapshot === loaded || sameJsonValue(JSON.parse(entry.snapshot), JSON.parse(loaded))) return entry;
  }

  prune(ids: Set<string>) {
    for (const id of this.inactive.keys()) if (!ids.has(id)) this.inactive.delete(id);
  }
}

function cameraRefs() {
  return {
    cameraStateRef: { current: null as StoredViewportPose | null },
    cameraTouchedRef: { current: false },
    appliedViewSequenceRef: { current: null as number | null },
    sceneHadMeshesRef: { current: false },
  };
}

export function cameraMemory() {
  return { ...cameraRefs(), workplane:cameraRefs() };
}

export const LabCamera = createContext<ReturnType<typeof cameraMemory> | null>(null);

export function useViewportMemory(shared: boolean) {
  const hosted = useContext(LabCamera);
  const session = useContext(LocalEditorContext)?.session;
  const fallback = useMemo(cameraRefs, []);
  const camera = session?.camera ?? hosted;
  if (useEditorMode()==='vassalite') return camera?.workplane ?? fallback;
  return shared ? camera ?? fallback : fallback;
}

export function useTabMemory(active: string | null, tabs: {id:string}[]) {
  const [memory] = useState(() => new TabMemory());
  const camera = useMemo(cameraMemory, [active]);
  useEffect(() => memory.prune(new Set(tabs.map(tab => tab.id))), [memory,tabs,active]);
  return {memory,camera};
}
