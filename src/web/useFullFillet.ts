import { useState, useRef, useEffect } from 'react';
import type { CadViewportPick } from '../contracts/render';
import type { PartFeatureControllerOptions } from './usePartFeatureController';
import type { usePartSelectionController } from './usePartSelectionController';
import { commitFullFillet } from './PartEdgeBlend';

const command = 'part.fullFillet';
type Selection = ReturnType<typeof usePartSelectionController>;
const same = (a: CadViewportPick, b: CadViewportPick) => a.meshId === b.meshId && a.faceIndex === b.faceIndex;
export function useFullFillet(o: PartFeatureControllerOptions, selection: Selection, standard: () => void) {
  const [faces,setFaces] = useState<CadViewportPick[]>([]);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const lock = useRef(false);
  const active = o.activeCommand === command;
  useEffect(() => { if (!active && faces.length) setFaces([]); }, [active]);
  function begin() {
    const start = o.selectedPick?.kind === 'face' && o.selectedPick.sourceFeatureId ? [o.selectedPick] : [];
    setFaces(start);
    setError('');
    o.setActiveCommand(command);
    o.setPanel('parameters');
    o.setActiveWorkspace('solid');
    o.beginPartSelection('face');
    o.setNotice('Выберите торец и две противоположные грани');
  }
  function change(next: CadViewportPick[]) {
    if (lock.current) return;
    setError('');
    setFaces(next);
    const current = next.at(-1);
    if (current) selection.handleViewportPick(current);
    else selection.clearSelectedPick();
  }
  function pick(face: CadViewportPick) {
    if (face.kind !== 'face' || !face.sourceFeatureId || lock.current) return;
    if (faces.some(prev => same(prev,face))) change(faces.filter(prev => !same(prev,face)));
    else if (faces.length && faces[0].meshId !== face.meshId) setError('Выберите грани одного тела');
    else if (faces.length === 3) setError('Снимите одну из трёх граней повторным нажатием');
    else change([...faces, face]);
  }
  const valid = faces.length === 3 && !busy;
  async function commit() {
    if (!valid || lock.current) return;
    lock.current = true;
    setBusy(true);
    let message = '';
    try {
      const done = await commitFullFillet(o.app, faces, text => { message = text; o.setNotice(text); });
      if (!done) { setError(message || 'Не удалось скруглить торец'); return; }
      o.clearTransientSelection();
      o.setActiveCommand(null);
      o.setPanel('tree');
      o.setActiveWorkspace('solid');
      o.setNotice('Полное скругление построено');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return {active, selected: active ? faces : undefined, faces, valid, error, busy, begin, standard, commit, pick, undo: () => change(faces.slice(0,-1))};
}
