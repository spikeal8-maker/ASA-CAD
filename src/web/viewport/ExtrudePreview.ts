import { useLayoutEffect, useMemo, useRef } from 'react';
import type { CadDocument, CadSketch } from '../../contracts/document';
import type { CadRenderModel } from '../../contracts/render';
import type { ExtrudeOperationController } from '../useExtrudeOperationController';
import type { SceneTool } from '../ViewportPresentation';
import { previewCircles, previewGeometry, previewProfile, previewSpan, type PreviewProfile } from './ExtrudePreviewGeometry';
import { createExtrudeHandle } from './ExtrudePreviewHandle';
import { firstProfileFrame } from './ExtrudePreviewFit';
import './extrude-preview.css';

type State = { base: PreviewProfile | null; source: PreviewProfile | null; invalid: boolean; cut: boolean; controls: ExtrudeOperationController };
type Update = (state: State) => void;

/** One transient overlay in the live scene, with no objects registered for selection or history. */
function toolFor(state: { current: State }, listeners: Set<Update>): SceneTool {
  return (three, scene, camera, canvas, records, render, controls) => {
    const fit = records.length ? null : firstProfileFrame(three, camera, canvas, render, controls);
    const message = document.createElement('div');
    message.className = 'extrude-preview-message';
    message.setAttribute('role', 'status');
    message.hidden = true;
    canvas.parentElement!.append(message);
    const handle = createExtrudeHandle(three, canvas, camera, distance => {
      const { cut, controls } = state.current;
      if (cut) controls.setCutDistance(distance);
      else controls.setDistance(distance);
    });
    function createGhost(source: PreviewProfile,initial:State,signature:string) {
      const { solid, base, normal, anchor, rotation,blocked } = previewGeometry(three, source,initial.cut?undefined:initial.controls);
      const faces = new three.MeshStandardMaterial({
        transparent: true, depthWrite: false, side: three.DoubleSide, roughness: .6, metalness: .03,
        polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      });
      const borders = new three.LineBasicMaterial({ transparent: true, opacity: .95, depthWrite: false });
      const body = new three.Mesh(solid, faces);
      const edges = new three.LineSegments(new three.EdgesGeometry(solid, 18), borders);
      const group = new three.Group();
      group.name = 'profile-extrusion-preview';
      body.renderOrder = 10;
      edges.renderOrder = 11;
      group.add(body, edges);
      group.setRotationFromMatrix(rotation);
      scene.add(group);
      const tip = anchor.clone(), axis = normal.clone();
      edges.frustumCulled = false;
      edges.onBeforeRender = () => handle.project(tip, axis);
      return {
        source,signature,
        refresh({ cut, controls, invalid }: State) {
          const span = previewSpan(source, cut, controls);
          if(blocked){
            message.textContent='Граница должна быть за всем профилем. Проверьте направление и наклон.';
            message.hidden=false;group.visible=false;handle.sync(null);return;
          }
          message.hidden = !invalid && (!!span || !cut || controls.cutEnd !== 'blind' || !(controls.cutDistance > 0));
          if (!message.hidden) message.textContent = invalid
            ? 'Проверьте диаметры и центры. Показан последний допустимый профиль.'
            : 'Направление выреза не определено. Проверьте сечение и глубину в параметрах.';
          handle.sync(!cut&&controls.limits?.endPlane?null:span);
          group.visible = !!span;
          if (!span) return;
          group.position.copy(base).addScaledVector(normal, span.start);
          group.scale.z = span.length;
          fit?.capture(group, controls.profileId);
          tip.copy(anchor).addScaledVector(normal, span.tip);
          axis.copy(normal).multiplyScalar(span.slope);
          faces.color.set(cut ? 0xff6a3e : 0x42b5fa);
          faces.opacity = cut ? .38 : .48;
          borders.color.set(cut ? 0xb6371c : 0x0069a5);
          // The negative tool remains visible inside the solid, including the far cap of a blind cut.
          faces.depthTest = borders.depthTest = !cut && !controls.editingId;
        },
        dispose() {
          group.removeFromParent();
          solid.dispose();
          edges.geometry.dispose();
          faces.dispose();
          borders.dispose();
        },
      };
    }
    let ghost: ReturnType<typeof createGhost> | null = null;
    const update = (next: State) => {
      if (next.source) canvas.dataset.previewProfileArea = String(next.source.profile.area);
      else delete canvas.dataset.previewProfileArea;
      canvas.dataset.previewProfileInvalid = String(next.invalid);
      const {limits:l,distance,direction}=next.controls;
      const signature=!next.cut&&(l?.slopeU||l?.slopeV||l?.endPlane)?JSON.stringify([l,distance,direction]):'';
      if (next.source !== ghost?.source||signature!==ghost?.signature) {
        ghost?.dispose();
        ghost = next.source ? createGhost(next.source,next,signature) : null;
      }
      if (ghost) ghost.refresh(next);
      else { message.hidden = true; handle.sync(null); }
      render();
    };
    update(state.current);
    listeners.add(update);
    return () => {
      listeners.delete(update);
      fit?.dispose();
      handle.dispose();
      message.remove();
      delete canvas.dataset.previewProfileArea;
      delete canvas.dataset.previewProfileInvalid;
      ghost?.dispose();
    };
  };
}

/** Changing the depth must not re-create the WebGL context, camera, selection or sketch mesh. */
export function useExtrudePreview(
  document: Readonly<CadDocument>, model: CadRenderModel | null, activeCommand: string | null,
  extrude: ExtrudeOperationController, solvedSketch?: Readonly<CadSketch> | null,
): SceneTool | undefined {
  const cut = activeCommand === 'part.cutExtrude';
  const enabled = cut || activeCommand === 'part.extrude';
  const part = enabled && document.kind === 'part' ? document : null;
  const sketch = solvedSketch?.id === extrude.profileId ? solvedSketch
    : part?.sketches.find(item => item.id === extrude.profileId && !item.dimensionIds.length && !item.constraintIds.length);
  const base = useMemo(() => part && sketch ? previewProfile(part, sketch, model) : null, [part, sketch, model]);
  // The controller recreates field callbacks on every render. Re-tessellate
  // only for a new profile or a different set of geometric values.
  const fields = extrude.editingId ? extrude.profileFields : undefined;
  const signature = fields?.map(f => f.key + '=' + f.value).join('|');
  const draft = useMemo(() => part && sketch && base && fields?.length
    ? previewCircles(part, sketch, model, base, fields) : base, [part, sketch, model, base, signature]);
  const invalid = !!base && !draft;
  const state = useRef<State>({ base, source: draft ?? base, invalid, cut, controls: extrude });
  const listeners = useMemo(() => new Set<Update>(), []);
  const tool = useMemo(() => toolFor(state, listeners), [listeners]);
  useLayoutEffect(() => {
    const prior = state.current;
    const old = prior.controls;
    const sameEdit = prior.base === base && extrude.editingId === old.editingId && extrude.profileId === old.profileId;
    const source = invalid && sameEdit ? prior.source : draft ?? base;
    state.current = { base, source, invalid, cut, controls: extrude };
    if (source !== prior.source || invalid !== prior.invalid || cut !== prior.cut || extrude.editingId !== old.editingId || extrude.distance !== old.distance ||
      extrude.direction !== old.direction || extrude.cutEnd !== old.cutEnd || extrude.cutDistance !== old.cutDistance||
      extrude.limits!==old.limits) {
      for (const update of listeners) update(state.current);
    }
  });
  return enabled ? tool : undefined;
}
