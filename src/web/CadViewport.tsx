import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CadPlaneName } from '../contracts/commands';
import type { CadRenderModel, CadViewportPick } from '../contracts/render';
import type { CadBodyId } from '../contracts/ids';
import { partReferenceScene } from './viewport/PartReferenceGeometry';
import { createViewportMeshLayer } from './viewport/ViewportMeshLayer';
import { createViewportLighting } from './viewport/ViewportLighting';
import { createPlaneProjection, storeViewportPose } from './viewport/ViewportProjection';
import { pointerHits } from './viewport/ViewportPointerHits';
import { type SceneTool, restoreCamera, applyViewportCameraPose, viewportSpan, disposeViewport, loadViewportPresentation, viewportFrame } from './ViewportPresentation';
import { useViewportMemory } from './launcher/TabMemory';
import { useEditorMode } from './EditorMode';
import {
  resolveViewportPickCandidates,
  type ViewportPickCandidate,
  type ViewportPickResolution,
  type ViewportSelectionMode,
} from './viewport/ViewportPicking';
import { ViewportSelectionController } from './viewport/ViewportSelectionController';
import { SketchOverlayLayer } from './viewport/SketchOverlayLayer';
import type { SketchOverlayModel } from './viewport/SketchOverlayModel';
import {
  ViewportCameraController,
  type CadViewportViewName,
  type ViewportCameraPose,
} from './viewport/ViewportCameraController';
import './runtime.css';

export type { CadViewportViewName } from './viewport/ViewportCameraController';

export interface CadViewportViewCommand {
  sequence: number;
  view: CadViewportViewName;
}

export interface CadViewportProps {
  model: CadRenderModel | null;
  /** Transient 2D Sketch overlay; separate from B-Rep. */
  sketchOverlay?: SketchOverlayModel | null;
  sketchPlane?: CadPlaneName;
  selectionMode?: ViewportSelectionMode;
  selectedPick?: CadViewportPick | null;
  pickedFaces?: readonly CadViewportPick[];
  fixedPick?: CadViewportPick | null;
  onPick?: (pick: CadViewportPick) => void;
  /** Called only when multiple near-depth semantic targets compete under the cursor. */
  onPickCandidates?: (candidates: readonly ViewportPickCandidate[]) => void;
  viewCommand?: CadViewportViewCommand;
  selectedBodyId?: CadBodyId | null;
  onBodySelect?: (bodyId: CadBodyId | null, pick?: CadViewportPick) => void;
  sceneTool?: SceneTool;
  referencePlanes?: readonly CadPlaneName[] | null;
  selectedPlane?: CadPlaneName | null;
  onPlaneSelect?: (plane: CadPlaneName) => void;
}

interface ViewportInteractionBridge {
  syncPicks(): void;
  setSelectionMode(mode: ViewportSelectionMode): void;
  setView(view: CadViewportViewName): void;
  setSelectedBodyId(bodyId: CadBodyId | null): void;
  setSelectedPlane(plane: CadPlaneName | null): void;
}

export function CadViewport({
  model,
  sketchOverlay = null,
  sketchPlane,
  selectionMode = 'none',
  onPick, selectedPick, fixedPick, pickedFaces,
  onPickCandidates,
  viewCommand,
  selectedBodyId = null,
  onBodySelect,
  sceneTool,
  referencePlanes = null,
  selectedPlane = null,
  onPlaneSelect,
}: CadViewportProps) {
  const mode = useEditorMode();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const selectionModeRef = useRef(selectionMode);
  const picks = useRef({selectedPick, fixedPick, pickedFaces});
  const onPickRef = useRef(onPick);
  const onPickCandidatesRef = useRef(onPickCandidates);
  const selectedBodyIdRef = useRef<CadBodyId | null>(selectedBodyId);
  const onBodySelectRef = useRef(onBodySelect);
  const selectedPlaneRef = useRef<CadPlaneName | null>(selectedPlane);
  const onPlaneSelectRef = useRef(onPlaneSelect);
  const {cameraTouchedRef,sceneHadMeshesRef,appliedViewSequenceRef,cameraStateRef} =
    useViewportMemory(mode!=='vassalite' && !!viewCommand && !!referencePlanes);
  const referenceKey = referencePlanes?.join(',') ?? '';
  const viewCommandRef = useRef(viewCommand);
  const interactionRef = useRef<ViewportInteractionBridge | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    picks.current = {selectedPick, fixedPick, pickedFaces};
    interactionRef.current?.syncPicks();
  }, [selectedPick, fixedPick, pickedFaces, selectionMode]);

  useEffect(() => {
    onPickRef.current = onPick;
  }, [onPick]);

  useEffect(() => {
    onPickCandidatesRef.current = onPickCandidates;
  }, [onPickCandidates]);

  useEffect(() => {
    onBodySelectRef.current = onBodySelect;
    onPlaneSelectRef.current = onPlaneSelect;
  }, [onBodySelect, onPlaneSelect]);

  useEffect(() => {
    selectedPlaneRef.current = selectedPlane;
    interactionRef.current?.setSelectedPlane(selectedPlane);
  }, [selectedPlane]);

  useEffect(() => {
    selectionModeRef.current = selectionMode;
    interactionRef.current?.setSelectionMode(selectionMode);
  }, [selectionMode]);

  useEffect(() => {
    selectedBodyIdRef.current = selectedBodyId;
    interactionRef.current?.setSelectedBodyId(selectedBodyId);
  }, [selectedBodyId]);

  useEffect(() => {
    viewCommandRef.current = viewCommand;
    if (viewCommand && viewCommand.sequence > 0) cameraTouchedRef.current = true;
    if (!viewCommand || !interactionRef.current) return;
    if (appliedViewSequenceRef.current === viewCommand.sequence) return;
    interactionRef.current.setView(viewCommand.view);
    appliedViewSequenceRef.current = viewCommand.sequence;
  }, [viewCommand?.sequence, viewCommand?.view]);

  // Replace the scene in the same commit as the new model so a visible canvas matches the current props.
  useLayoutEffect(() => {
    const host = hostRef.current;
    const meshes = model?.meshes ?? [];
    const planeIds = referenceKey ? referenceKey.split(',') as CadPlaneName[] : [];
    if (!host || (meshes.length === 0 && planeIds.length === 0)) return;

    let disposed = false;
    let cleanup = () => {};
    setError(null);

    void loadViewportPresentation(mode)
      .then(([THREE, controlsModule, createViewportReferenceLayer]) => {
        if (disposed || !hostRef.current) return;

        const scene = new THREE.Scene();
        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.domElement.className = `cad-viewport-canvas selection-${selectionModeRef.current}`;
        renderer.domElement.tabIndex = 0;
        host.appendChild(renderer.domElement);

        const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100000);
        camera.up.set(0, 0, 1);
        const lighting = createViewportLighting(THREE, scene);

        const meshLayer = createViewportMeshLayer(THREE, meshes, mode);
        const meshRecords = meshLayer.records;
        scene.add(meshLayer.group);
        const reference = planeIds.length ? partReferenceScene(planeIds, model && meshes.length ? model.bounds : null) : null;
        const referenceLayer = reference ? createViewportReferenceLayer(THREE, reference, () => render()) : null;
        if (referenceLayer) scene.add(referenceLayer.group);

        const { center, diagonal } = viewportFrame(THREE, camera, model && meshes.length ? model.bounds : reference!.bounds);

        const controls = new controlsModule.OrbitControls(camera, renderer.domElement);
        controls.enableDamping = false;
        controls.screenSpacePanning = true;
        controls.zoomToCursor = true;
        controls.enablePan = true;
        controls.enableRotate = true;
        controls.enableZoom = true;
        controls.minDistance = Math.max(diagonal * 0.02, 0.05);
        controls.maxDistance = diagonal * 50;
        controls.mouseButtons.LEFT = null;
        controls.mouseButtons.MIDDLE = THREE.MOUSE.PAN;
        controls.mouseButtons.RIGHT = THREE.MOUSE.ROTATE;
        controls.touches.ONE = THREE.TOUCH.ROTATE;
        controls.touches.TWO = THREE.TOUCH.DOLLY_PAN;

        const fitFirstModel = meshes.length > 0 && !sceneHadMeshesRef.current && !cameraTouchedRef.current;
        sceneHadMeshesRef.current = meshes.length > 0;
        if (fitFirstModel) appliedViewSequenceRef.current = null;
        if (cameraStateRef.current && !fitFirstModel) {
          restoreCamera(camera,controls,cameraStateRef.current,mode);
        } else {
          camera.position.set(
            center.x + diagonal * 0.95,
            center.y - diagonal * 1.15,
            center.z + diagonal * 0.8,
          );
          controls.target.copy(center);
          camera.up.set(0, 0, 1);
        }
        camera.lookAt(controls.target);
        controls.update();
        lighting.sync(camera, controls.target);

        const raycaster = new THREE.Raycaster();
        const pointer = new THREE.Vector2();


        const selection = new ViewportSelectionController(
          selectionModeRef.current,
          selectedBodyIdRef.current,
          selectedPlaneRef.current,
        );
        let viewChangeCount = 0;

        const writeCameraState = () => {
          const currentHost = hostRef.current;
          if (!currentHost) return;
          cameraStateRef.current = storeViewportPose(currentHost, camera, controls.target, viewChangeCount, mode==='fusion');
        };

        const project = sketchPlane && createPlaneProjection(host, camera, controls.target, sketchPlane);
        const size = new THREE.Vector2();
        const render = () => {
          renderer.render(scene, camera);
          if (project) {
            renderer.getSize(size);
            project(size.x, size.y);
          }
        };
        const detachTool = sceneTool?.(THREE, scene, camera, renderer.domElement, meshRecords, render, controls);
        const onCameraChange = () => {
          viewChangeCount += 1;
          lighting.sync(camera, controls.target);
          writeCameraState();
          render();
        };
        const onNavigationStart = () => { cameraTouchedRef.current = true; };
        controls.addEventListener('change', onCameraChange);
        controls.addEventListener('start', onNavigationStart);
        host.dataset.sceneRevision = model && meshes.length ? model.runtimeRevision : 'reference';
        writeCameraState();

        const finishViewMutation = (view: CadViewportViewName, pose: ViewportCameraPose) => {
          applyViewportCameraPose(camera, controls, view, pose, mode);
          const currentHost = hostRef.current;
          if (currentHost) currentHost.dataset.viewName = view;
          writeCameraState();
          render();
        };

        const cameraController = new ViewportCameraController({
          center: [center.x, center.y, center.z],
          diagonal: viewportSpan(mode,diagonal,meshes.length),
          readState: () => ({
            position: [camera.position.x, camera.position.y, camera.position.z],
            target: [controls.target.x, controls.target.y, controls.target.z],
            up: [camera.up.x, camera.up.y, camera.up.z],
            fovDegrees: camera.fov,
            aspect: camera.aspect,
            minDistance: controls.minDistance,
            maxDistance: controls.maxDistance,
          }),
          applyPose: finishViewMutation,
        });

        const setView = (view: CadViewportViewName) => cameraController.setView(view);

        const refreshMaterials = () => {
          const snapshot = selection.getSnapshot();
          meshLayer.refresh(snapshot, picks.current.selectedPick, picks.current.fixedPick, picks.current.pickedFaces);
          referenceLayer?.refresh(snapshot);
        };

        const setSelectionMode = (mode: ViewportSelectionMode) => {
          selection.setMode(mode);
          renderer.domElement.className = `cad-viewport-canvas selection-${mode}`;
          renderer.domElement.style.cursor = 'default';
          refreshMaterials();
          render();
        };
        const setSelectedBodyId = (bodyId: CadBodyId | null) => {
          selectedBodyIdRef.current = bodyId;
          selection.setExternalBodySelection(bodyId);
          refreshMaterials();
          render();
        };
        const setSelectedPlane = (plane: CadPlaneName | null) => {
          selection.setExternalPlaneSelection(plane);
          refreshMaterials();
          render();
        };
        const syncPicks = () => {
          selection.resetCommandSelection();
          refreshMaterials();
          render();
        };
        interactionRef.current = { syncPicks, setSelectionMode, setView, setSelectedBodyId, setSelectedPlane };
        refreshMaterials();

        const hit = (event: PointerEvent) => {
          const current = selectionModeRef.current;
          const preselect = mode !== 'vassalite' && current === 'none' && !!onPickRef.current;
          const { targets, surface } = pointerHits(event, renderer.domElement, camera, pointer, raycaster,
            meshRecords, current, () => referenceLayer?.hits(raycaster) ?? [], preselect);
          const resolution = resolveViewportPickCandidates(targets, current);
          host.dataset.pickCandidateCount = String(resolution.ordered.length);
          host.dataset.pickAmbiguous = String(resolution.ambiguous);
          host.dataset.pickPrimaryKind = resolution.primary?.kind ?? '';
          const candidate = resolution.primary;
          const detail = candidate?.kind === 'body' && candidate.bodyId === surface?.bodyId ? surface : undefined;
          return { candidate, detail, resolution };
        };

        const offerAmbiguousCandidates = (resolution: ViewportPickResolution): boolean => {
          if (!resolution.ambiguous || !onPickCandidatesRef.current) return false;
          onPickCandidatesRef.current(resolution.ordered);
          return true;
        };

        const onPointerMove = (event: PointerEvent) => {
          const current = selectionModeRef.current;
          const result = event.buttons || current === 'sketch' ? null : hit(event);
          const target = result?.detail ?? result?.candidate ?? null;
          selection.setHover(target);
          refreshMaterials();
          renderer.domElement.style.cursor = event.buttons ? 'grabbing'
            : !target ? 'default' : current === 'none' ? 'pointer' : 'crosshair';
          render();
        };

        const onPointerLeave = () => {
          selection.clearHover();
          refreshMaterials();
          renderer.domElement.style.cursor = 'default';
          render();
        };

        let press: [number,number] | null = null;
        const onPointerClick = (event: PointerEvent) => {
          if (event.button !== 0 || selectionModeRef.current === 'sketch') return;
          if (press && Math.hypot(event.clientX-press[0],event.clientY-press[1]) > 5) return;
          const { candidate, detail, resolution } = hit(event);
          if (offerAmbiguousCandidates(resolution)) return;
          if (!candidate && selectionModeRef.current !== 'none') return;
          selection.select(candidate);
          refreshMaterials();
          render();
          if (candidate?.kind === 'base-plane') onPlaneSelectRef.current?.(candidate.planeId);
          else if (candidate?.kind === 'face' || candidate?.kind === 'edge') onPickRef.current?.(candidate);
          else {
            const bodyId = candidate?.kind === 'body' ? candidate.bodyId : null;
            selectedBodyIdRef.current = bodyId;
            onBodySelectRef.current?.(bodyId, detail);
          }
        };

        const onPointerDown = (event: PointerEvent) => {
          press = event.button === 0 ? [event.clientX,event.clientY] : null;
          if (event.button === 1 || event.button === 2) {
            renderer.domElement.style.cursor = 'grabbing';
          }
        };
        const onPointerUp = () => {
          renderer.domElement.style.cursor = selectionModeRef.current === 'none' ? 'default' : 'crosshair';
        };
        const onContextMenu = (event: MouseEvent) => {
          event.preventDefault();
        };

        renderer.domElement.addEventListener('pointermove', onPointerMove);
        renderer.domElement.addEventListener('pointerleave', onPointerLeave);
        renderer.domElement.addEventListener('pointerdown', onPointerDown);
        renderer.domElement.addEventListener('pointerup', onPointerUp);
        renderer.domElement.addEventListener('click', onPointerClick);
        renderer.domElement.addEventListener('contextmenu', onContextMenu);

        const resize = () => {
          const current = hostRef.current;
          if (!current) return;
          const box = current.getBoundingClientRect();
          const width = Math.max(box.width, 1);
          const height = Math.max(box.height, 1);
          renderer.setSize(width, height, false);
          meshLayer.size?.set(width, height);
          // The aspect must come from the same fractional rect the live camera
          // snapshot validates against (browser zoom makes clientWidth/Height
          // integers diverge from the CSS rect by a fraction).
          const resized = camera.aspect !== width / height;
          camera.aspect = width / height;
          camera.updateProjectionMatrix();
          if (mode === 'vassalite' && resized && !cameraTouchedRef.current) setView('isometric');
          else render();
        };
        const observer = new ResizeObserver(resize);
        observer.observe(host);
        resize();
        const pendingViewCommand = viewCommandRef.current;
        if (pendingViewCommand && appliedViewSequenceRef.current !== pendingViewCommand.sequence) {
          setView(pendingViewCommand.view);
          appliedViewSequenceRef.current = pendingViewCommand.sequence;
        }

        cleanup = () => {
          interactionRef.current = null;
          observer.disconnect();
          controls.removeEventListener('change', onCameraChange);
          controls.removeEventListener('start', onNavigationStart);
          controls.dispose();
          renderer.domElement.removeEventListener('pointermove', onPointerMove);
          renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
          renderer.domElement.removeEventListener('pointerdown', onPointerDown);
          renderer.domElement.removeEventListener('pointerup', onPointerUp);
          renderer.domElement.removeEventListener('click', onPointerClick);
          renderer.domElement.removeEventListener('contextmenu', onContextMenu);
          detachTool?.();
          meshLayer.dispose();
          referenceLayer?.dispose();
          disposeViewport(renderer);
        };
      })
      .catch((reason: unknown) => {
        if (!disposed) setError(reason instanceof Error ? reason.message : String(reason));
      });

    return () => {
      disposed = true;
      cleanup();
    };
  }, [model, referenceKey, mode, sketchPlane, sceneTool]);

  const bounds = model
    ? [model.bounds.minX, model.bounds.minY, model.bounds.minZ, model.bounds.maxX, model.bounds.maxY, model.bounds.maxZ].join(',')
    : '';

  return (
    <div
      ref={hostRef}
      className="cad-viewport"
      data-testid="cad-viewport"
      data-runtime-revision={model?.runtimeRevision ?? ''}
      data-selection-mode={selectionMode}
      data-selected-faces={pickedFaces?.length}
      data-selected-surface={selectedPick?.kind ?? ''}
      data-picked-index={selectedPick?.faceIndex ?? selectedPick?.segmentIndex ?? ''}
      data-selected-body-id={selectedBodyId ?? ''}
      data-bounds={bounds}
      data-reference-planes={referenceKey}
      data-selected-plane={selectedPlane ?? ''}
    >
      <SketchOverlayLayer model={sketchOverlay} />
      {error && <div className="cad-viewport-error">{error}</div>}
    </div>
  );
}
