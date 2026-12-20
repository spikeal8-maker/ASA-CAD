import { isSketchSupportError } from '../contracts/sketchSupport';
import { commitEdgeBlend } from './PartEdgeBlend';
import { filletTarget } from '../contracts/partFillet';
import { usePressPullController } from './fusion/PressPullController';
import { useState, type Dispatch, type SetStateAction } from 'react';
import type { CadApplication } from '../contracts/application';
import type { CadPlaneName } from '../contracts/commands';
import type { CadDocument, CadSketch } from '../contracts/document';
import type { CadSketchId, CadStableReferenceId } from '../contracts/ids';
import type { CadViewportPick } from '../contracts/render';
import type { CadWorkspacePanel, PartSketchSelectionMode, SetWorkspace } from './PartSketchWorkspaceTypes';
import { hasCircle, hasRectangle, partDocument } from './PartSketchWorkspaceModel';
import { usePartFeatureProfile } from './usePartFeatureProfile';
import { useCutOperationController } from './useCutOperationController';
import { useExtrudeOperationController } from './useExtrudeOperationController';

export interface PartFeatureControllerOptions {
  app: CadApplication;
  document: Readonly<CadDocument>;
  renderModelAvailable: boolean;
  activeCommand: string | null;
  activeSketchId: CadSketchId | null;
  sketch: Readonly<CadSketch> | null;
  selectedPick: CadViewportPick | null;
  selectedPlane: CadPlaneName | null;
  selectBasePlane(plane: CadPlaneName): void;
  setActiveCommand: Dispatch<SetStateAction<string | null>>;
  setActiveWorkspace: SetWorkspace;
  setPanel(panel: CadWorkspacePanel): void;
  setNotice(message: string): void;
  activateSketch(sketchId: CadSketchId): void;
  beginPartSelection(mode: PartSketchSelectionMode): void;
  clearTransientSelection(): void;
}

export function usePartFeatureController(options: PartFeatureControllerOptions) {
  const {
    app, document, renderModelAvailable, activeSketchId, sketch, selectedPick, selectedPlane, selectBasePlane,
    setActiveCommand, setActiveWorkspace, setPanel, setNotice, activateSketch, beginPartSelection, clearTransientSelection,
  } = options;

  const sketchPlane = selectedPlane ?? 'XY';
  const [filletRadius, setFilletRadius] = useState(1);

  const pressPull = usePressPullController(options);
  const part = partDocument(document);
  const rectangleReady = hasRectangle(sketch);
  const circleReady = hasCircle(sketch);
  const hasSolid = Boolean(part?.bodies.length);
  const profile = usePartFeatureProfile(app, sketch?.id ?? null);
  const cut = useCutOperationController({ ...options, profile, rebuild: rebuildFeature });
  const canFillet = Boolean(part && !activeSketchId && renderModelAvailable && filletTarget(part));
  const extrude = useExtrudeOperationController({ ...options, profile });

  function beginCreateSketch() {
    if (document.kind !== 'part') return;
    setActiveCommand('part.sketch.create');
    setPanel('parameters');
    if (hasSolid && renderModelAvailable) {
      beginPartSelection('face');
      setActiveWorkspace('solid');
      setNotice('Выберите плоскую грань или плоскость');
    } else {
      beginPartSelection('none');
      setActiveWorkspace('sketch');
      if (!selectedPlane) selectBasePlane('XY');
      setNotice('Выберите плоскость и создайте эскиз');
    }
  }

  async function commitCreateSketch() {
    const onFace = Boolean(partDocument(app.getDocument())?.bodies.length) && !selectedPlane;
    const create = (support:CadPlaneName|CadStableReferenceId) => ({id:'sketch.create' as const,payload:{support}});
    let result;
    if (!onFace) result = await app.execute(create(sketchPlane));
    else {
      if (selectedPick?.kind !== 'face' || !selectedPick.sourceFeatureId) return setNotice('Выберите плоскую грань модели');
      const {sourceFeatureId, point} = selectedPick;
      const request = {kind:'face' as const,sourceFeatureId,point,semanticRole:'sketch-support-face'};
      try {
        result = app.executeReferenced
          ? await app.executeReferenced([request],([id])=>create(id))
          : await app.execute(create(await app.captureReference(request)));
      } catch(error) {
        return setNotice(error instanceof Error ? error.message : String(error));
      }
    }
    const createdSketchId = result.createdIds?.[0] as CadSketchId | undefined;
    if (!result.ok || !createdSketchId) {
      if (isSketchSupportError(result.error?.message)) { clearTransientSelection(); beginPartSelection('face'); }
      setNotice(result.error?.message ?? 'Не удалось создать эскиз');
      return;
    }
    activateSketch(createdSketchId);
    const supportText = onFace ? 'выбранной грани' : `плоскости ${sketchPlane}`;
    setActiveCommand(null);
    setPanel('tree');
    setActiveWorkspace('sketch');
    clearTransientSelection();
    setNotice(`Создан эскиз на ${supportText}`);
  }

  function beginFillet() {
    if (!canFillet) return;
    setActiveWorkspace('solid');
    setActiveCommand('part.fillet');
    setPanel('parameters');
    beginPartSelection('edge');
    setNotice(selectedPick?.kind==='edge' ? 'Задайте радиус' : 'Выберите ребро на модели');
  }

  async function commitFillet() {
    if (await commitEdgeBlend(app, selectedPick, 'fillet', filletRadius, setNotice))
      finishFeature(`Скругление R${filletRadius} построено локально`);
  }

  async function rebuildFeature(progress: string, failure: string, done: string) {
    setNotice(progress);
    const rebuildResult = await app.execute({ id: 'document.rebuild', payload: {} });
    if (!rebuildResult.ok) {
      setNotice(rebuildResult.error?.message ?? failure);
      return;
    }
    finishFeature(done);
  }

  function finishFeature(done: string) {
    setActiveCommand(null);
    setPanel('tree');
    setActiveWorkspace('solid');
    clearTransientSelection();
    setNotice(done);
  }

  return {
    part, pressPull, sketchPlane, setSketchPlane: selectBasePlane, filletRadius, setFilletRadius,
    rectangleReady, circleReady, hasSolid, canCut: cut.canStart, cutDisabledReason: cut.disabledReason, canFillet, extrude,
    beginCreateSketch, commitCreateSketch, beginCut: cut.begin, commitCut: cut.commit, beginFillet, commitFillet,
  };
}
