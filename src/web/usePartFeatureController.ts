import { useSketchSupport } from './useSketchSupport';
import type { CadReferenceCaptureRequest } from '../contracts/runtime';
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
    app, document, renderModelAvailable, activeSketchId, sketch, selectedPick, selectBasePlane,
    setActiveCommand, setActiveWorkspace, setPanel, setNotice, beginPartSelection, clearTransientSelection,
  } = options;

  const support=useSketchSupport(options,createFromFace);
  const [filletRadius,setFilletRadius]=useState(1);

  const pressPull=usePressPullController(options);
  const part=partDocument(document);
  const rectangleReady = hasRectangle(sketch);
  const circleReady = hasCircle(sketch);
  const hasSolid = !!part?.bodies.length;
  const profile=usePartFeatureProfile(app,sketch?.id??null);
  const cut=useCutOperationController({...options,profile,rebuild:rebuildFeature});
  const canFillet = !!(part && !activeSketchId && renderModelAvailable && filletTarget(part));
  const extrude=useExtrudeOperationController({...options,profile});

  async function createFromFace(request:CadReferenceCaptureRequest) {
    const create=(support:CadStableReferenceId)=>({id:'sketch.create' as const,payload:{support}});
    return app.executeReferenced
      ? app.executeReferenced([request],([id])=>create(id))
      : app.execute(create(await app.captureReference(request)));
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
    part, pressPull, ...support, solvedProfile: profile.getSnapshot()?.sketch, setSketchPlane: selectBasePlane, filletRadius, setFilletRadius,
    rectangleReady, circleReady, hasSolid, canCut: cut.canStart, cutDisabledReason: cut.disabledReason, canFillet, extrude,
    beginCut: cut.begin, commitCut:extrude.editingId?extrude.commit:cut.commit, beginFillet, commitFillet,
  };
}
