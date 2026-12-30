import {useExtrusionEdit} from './useExtrusionEdit';
import { applyExtrusionEdit } from './ExtrusionHistory';
import { useMemo,useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { CadApplication } from '../contracts/application';
import { serializeCadDocument, type CadDocument, type CadFeature, type CadSketch } from '../contracts/document';
import type { CadSketchId } from '../contracts/ids';
import type { CadWorkspacePanel, SetWorkspace } from './PartSketchWorkspaceTypes';
import { findSketch, partDocument } from './PartSketchWorkspaceModel';
import { clearPartSketchSelection, resolveEffectivePartSketch, selectPartSketch, useSelectedPartSketchId } from './PartSketchSelection';
import { extrudeAvailability } from './PartFeatureAvailability';
import {prismStop,readLimits,type PrismLimits,type PrismStop} from '../contracts/PrismLimits';
import type { PartFeatureProfile } from './PartFeatureProfile';
import {
  cutExtrudeOptionStore, cutExtrudeValidation, useCutExtrudeOptions,
  type CutExtrudeEnd,
} from './CutExtrudeOptions';

export type ExtrudeDirection = 'forward' | 'reverse' | 'symmetric';

export interface ExtrudeOperationController {
  limits?:PrismLimits;
  stops?:PrismStop[];
  setLimits?(values:PrismLimits):void;
  profileFields?: ReturnType<typeof useExtrusionEdit>['profileFields'];
  editingId: CadFeature['id'] | null;
  edit(feature: CadFeature): void;
  profileId: CadSketchId | null;
  profileName: string | null;
  profileSupport: string | null;
  profiles: readonly CadSketch[];
  selectProfile(id: string): void;
  additive: boolean;
  distance: number;
  setDistance(value: number): void;
  reverse: boolean;
  toggleReverse(): void;
  symmetric: boolean;
  setSymmetric(value: boolean): void;
  direction: ExtrudeDirection;
  setDirection(direction: ExtrudeDirection): void;
  cutEnd: CutExtrudeEnd;
  cutDistance: number;
  setCutEnd(end: CutExtrudeEnd): void;
  setCutDistance(value: number): void;
  clearCutError(): void;
  cutValidationError: string | null;
  validationError: string | null;
  canStart: boolean;
  disabledReason?: string;
  begin(): void;
  commit(): Promise<void>;
  reset(): void;
}

export interface ExtrudeOperationControllerOptions {
  app: CadApplication;
  activeCommand: string | null;
  profile: PartFeatureProfile;
  document: Readonly<CadDocument>;
  activeSketchId: CadSketchId | null;
  sketch: Readonly<CadSketch> | null;
  setActiveCommand: Dispatch<SetStateAction<string | null>>;
  setActiveWorkspace: SetWorkspace;
  setPanel(panel: CadWorkspacePanel): void;
  setNotice(message: string): void;
  clearTransientSelection(): void;
}

const availability = extrudeAvailability;

export function useExtrudeOperationController(
  options: ExtrudeOperationControllerOptions,
): ExtrudeOperationController {
  const [distance, setDistance] = useState(10);
  const [reverse, setReverse] = useState(false);
  const [symmetric, setSymmetricState] = useState(false);
  const [executionError, setExecutionError] = useState<string | null>(null);
  const cutOptions = useCutExtrudeOptions(options.profile);
  useSelectedPartSketchId(options.document);
  const part = partDocument(options.document);
  const [limits,setLimits]=useState<PrismLimits>({});
  const {target,edit,resolve,locked,updates,profileFields} = useExtrusionEdit(options, reset, setDistance, setDirection,setLimits);
  const stops=useMemo(()=>options.activeCommand==='part.extrude'?part?.constructions?.flatMap(c=>{
    try{const stop=prismStop(c);return stop?[stop]:[];}catch{return [];}
  }):[],[options.activeCommand,part?.constructions]);
  function invalidLimit(){
    try{readLimits({...limits,symmetric});}
    catch(e){return (e as Error).message;}
    if(limits.endPlane&&!stops?.some(s=>s.id===limits.endPlane))return 'Выберите плоскость или точку окончания';
    return executionError;
  }
  const running = useRef(false);

  async function commitEdit() {
    if (!target || !part || running.current) return;
    const cut = target.type === 'cut-extrude';
    const {sketch,availability} = inspect();
    const problem = !availability.enabled ? availability.reason :
      cut ? cutExtrudeValidation(cutOptions.end,cutOptions.distance) : validationError;
    if (!sketch || problem) return options.setNotice(problem ?? 'Нет эскиза');
    running.current = true;
    try {
      await applyExtrusionEdit(options,part,resolve(),sketch,distance,reverse,symmetric,cutOptions,updates,limits);
      options.setActiveCommand(null);
      options.clearTransientSelection();
      clearPartSketchSelection(part);
      options.setPanel(window.innerWidth < 900 ? 'closed' : 'tree');
      options.setNotice('Операция изменена');
    } catch (e) {
      const reason = e instanceof Error ? e.message : 'Ошибка перестроения';
      const message = !cut && reason.includes('Глубина выреза достигает обратной стороны')
        ? 'Глубина выреза достигает обратной стороны. Увеличьте высоту детали или измените глубину выреза.'
        : reason;
      if (cut) cutOptions.store.set({error:message});
      else setExecutionError(message);
      // The panel's alert clears immediately on correction. Avoid a stale duplicate toast.
    } finally {
      running.current = false;
    }
  }
  const fallbackSketch = findSketch(part, options.sketch?.id ?? null);
  const effectiveSketch = resolveEffectivePartSketch(options.document, options.activeSketchId, fallbackSketch);
  const currentAvailability = inspect().availability;
  // Profile selection is shared with tree and model picks. Keep dimensions when switching.
  useEffect(() => {
    setExecutionError(null);
    cutExtrudeOptionStore(options.profile).set({ error: null });
  }, [options.profile, effectiveSketch?.id, updates]);

  function selectProfile(id: string) {
    const current = partDocument(options.app.getDocument());
    if (locked || !current || current.documentId !== part?.documentId || options.activeSketchId) return;
    const sketch = current.sketches.find(s => s.id === id && s.entities.length);
    if (!sketch) return;
    options.clearTransientSelection();
    selectPartSketch(current, sketch.id);
  }

  const validationError = !currentAvailability.enabled
    ? currentAvailability.reason ?? 'Выдавливание недоступно'
    : Number.isFinite(distance) && distance > 0 ? invalidLimit() : 'Расстояние должно быть больше 0';

  function inspect() {
    const document = options.app.getDocument();
    const fallback = findSketch(partDocument(document), options.sketch?.id ?? null);
    const sketch = resolveEffectivePartSketch(document, options.activeSketchId, fallback);
    return {
      sketch,
      availability: availability(document, sketch, options.activeSketchId, options.profile.getSnapshot()),
    };
  }

  function reset() {
    setLimits({});
    setDistance(10);
    setReverse(false);
    setSymmetricState(false);
    setExecutionError(null);
  }

  function setSymmetric(value: boolean) {
    if(value)setLimits(({slopeU,slopeV})=>({slopeU,slopeV}));
    setSymmetricState(value);
    if (value) setReverse(false);
    setExecutionError(null);
  }

  function toggleReverse() {
    if (symmetric) return;
    setReverse((value) => !value);
    setExecutionError(null);
  }

  function setDirection(direction: ExtrudeDirection) {
    if(direction==='symmetric')setLimits(({slopeU,slopeV})=>({slopeU,slopeV}));
    setSymmetricState(direction === 'symmetric');
    setReverse(direction === 'reverse');
    setExecutionError(null);
  }

  function setCutEnd(end: CutExtrudeEnd) {
    cutExtrudeOptionStore(options.profile).set({ end, error: null });
  }

  function setCutDistance(value: number) {
    cutExtrudeOptionStore(options.profile).set({ distance: value, error: null });
  }

  function begin() {
    const current = inspect().availability;
    if (!current.enabled) {
      options.setNotice(current.reason ?? 'Выдавливание недоступно');
      return;
    }
    reset();
    options.setActiveCommand('part.extrude');
    options.setPanel('parameters');
    options.clearTransientSelection();
    options.setNotice('Задайте параметры выдавливания');
  }

  async function commit() {
    if (target) return commitEdit();
    if(invalidLimit()&&!executionError)return options.setNotice(invalidLimit()!);
    setExecutionError(null);
    const { sketch: currentSketch, availability: current } = inspect();
    if (!current.enabled || !currentSketch) {
      const message = current.reason ?? 'Выдавливание недоступно';
      setExecutionError(message);
      options.setNotice(message);
      return;
    }
    if (!Number.isFinite(distance) || distance <= 0) {
      options.setNotice('Расстояние должно быть больше 0');
      return;
    }

    const source = options.app.getDocument();
    const feature = await options.app.execute({
      id: 'feature.extrude',
      payload: {
        sketchId: currentSketch.id,
        ...readLimits(limits),
        ...(source.kind === 'part' && source.bodies.length ? { requireGrowth: true } : {}),
        distance,
        reverse: symmetric ? false : reverse,
        symmetric,
      },
    });
    if (!feature.ok) {
      const message = feature.error?.message ?? 'Не удалось создать выдавливание';
      setExecutionError(message);
      options.setNotice(message);
      return;
    }

    if (source !== options.app.getDocument() || source.kind !== 'part' ||
        !feature.changed || source.features.at(-1)?.id !== feature.createdIds?.[0]) return;
    const pending = serializeCadDocument(source);
    options.setNotice('Построение выдавливания…');
    const rebuild = await options.app.execute({ id: 'document.rebuild', payload: {} });
    if (!rebuild.ok) {
      if (rebuild.error?.code === 'CAD_OPERATION_SUPERSEDED' ||
          source !== options.app.getDocument() || pending !== serializeCadDocument(source)) return;
      const restored = await options.app.discardLastChange?.();
      const message = restored?.ok && restored.changed
        ? rebuild.error?.message ?? 'Ошибка перестроения'
        : 'После ошибки выдавливания не удалось восстановить модель';
      setExecutionError(message);
      options.setNotice(message);
      return;
    }

    options.setActiveCommand(null);
    options.setPanel('tree');
    options.setActiveWorkspace('solid');
    options.clearTransientSelection();
    options.setNotice(limits.endPlane?'Выдавливание до границы построено':`Выдавливание ${distance+(limits.backDistance??0)} мм построено локально`);
  }

  return {
    editingId: target?.id ?? null, edit, profileFields,
    limits,stops,setLimits(v){setExecutionError(null);setLimits(v);},
    profileId: effectiveSketch?.id ?? null,
    profileName: effectiveSketch?.name ?? null,
    profileSupport: effectiveSketch ? String(effectiveSketch.support) : null,
    profiles: locked || options.activeSketchId ? [] : part?.sketches ?? [],
    selectProfile,
    additive: target ? target.id !== part?.features[0]?.id : Boolean(part?.bodies.length),
    distance,
    setDistance: (value) => { setDistance(value); setExecutionError(null); },
    reverse,
    toggleReverse,
    symmetric,
    setSymmetric,
    direction: symmetric ? 'symmetric' : reverse ? 'reverse' : 'forward',
    setDirection,
    cutEnd: cutOptions.end,
    cutDistance: cutOptions.distance,
    setCutEnd,
    setCutDistance,
    clearCutError: () => cutExtrudeOptionStore(options.profile).set({ error: null }),
    cutValidationError: cutExtrudeValidation(cutOptions.end, cutOptions.distance) ?? cutOptions.error,
    validationError,
    canStart: currentAvailability.enabled,
    disabledReason: currentAvailability.reason,
    begin,
    commit,
    reset,
  };
}
