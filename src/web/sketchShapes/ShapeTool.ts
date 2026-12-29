import type { SpatialLink } from '../../contracts/projectionLinks';
import { supportsSurface } from '../../contracts/construction/surfaceCurves';
import { createContext, useRef } from 'react';
import { isProjection, shapeSteps, spatialCurve, surfaceModes, type SurfaceMode, type ShapeInput, type SketchShape } from '../../contracts/sketchShapes';
import { xyz, type V } from '../../contracts/construction/geometry';
import type { CadRenderModel } from '../../contracts/render';
import type { CadSketchPlaneFrame } from '../../contracts/sketchWorkplane';
import { changesSketch, isPointTool, sketchChanges, twoLines, type ChangeInput, type SketchChange } from '../../contracts/sketchChanges';
import type { SketchEditingControllerOptions } from '../useSketchEditingController';
import type { SketchMutationGate } from '../SketchWorkspaceMutationBindings';
import type { CadUiActionBindings } from '../CadUiAction';
import type { PartSketchWorkspace } from '../PartCadUiActionCatalogTypes';

export function useShapeTool(ctx: Omit<SketchEditingControllerOptions,'finishSession'>,
  gate: SketchMutationGate, cancel: () => void, finish:()=>Promise<void>) {
  const confirm = useRef<(() => Promise<void>) | undefined>(undefined);
  const {app,activeSketchId,activeCommand,setActiveCommand,setPanel,setNotice,clearTransientSelection} = ctx;
  const active = isPointTool(activeCommand);
  const doc=app.getDocument();
  const part=doc.kind==='part'?doc:undefined;
  const surfaces=part?.constructions?.filter(c=>supportsSurface(c))??[];
  return {
    active, confirm, cancel, accept:()=>confirm.current?.(),
    patterns:ctx.sketch?.patterns??[],
    surfaces, projections:ctx.sketch?.projections??[],
    owner:part?.features.filter(f=>!f.suppressed).at(-1)?.id,
    supportOwner:part?.stableReferences.find(r=>r.id===ctx.sketch?.support)?.ownerFeatureId,
    source:undefined as {body?:CadRenderModel;plane:CadSketchPlaneFrame} | undefined,
    hasBody:workspaceHasBody(),
    begin(mode: SketchShape | SketchChange | SurfaceMode) {
      clearTransientSelection();
      setActiveCommand(mode);
      setPanel('closed');
      setNotice('');
    },
    async commitSpace(mode:SurfaceMode,name:string,path:V[],link?:SpatialLink){
      if(!gate.isReady()){gate.reject();return;}
      const doc=app.getDocument();
      if(doc.kind!=='part'||activeCommand!==mode||!doc.sketches.includes(ctx.sketch!))
        throw Error('Эскиз изменился. Начните построение заново');
      const payload={op:'create' as const,tool:'chain',...link?{link}:{},values:[path.map(xyz).join('; ')],name};
      const result=await app.execute({id:'feature.construction',payload});
      if(!result.ok||!result.changed)throw Error(result.error?.message??'Не удалось построить 3D-кривую');
      await finish();
      setNotice(name+(link?' · создана связанная 3D-кривая':' · создана независимая 3D-ломаная'));
    },
    async commit(input: ShapeInput|ChangeInput) {
      if (!gate.isReady()) { gate.reject(); return; }
      const doc = app.getDocument();
      if (doc.kind!=='part' || input.mode!==activeCommand || input.sketchId!==activeSketchId ||
        !doc.sketches.includes(ctx.sketch!)) throw new Error('Эскиз изменился. Начните построение заново');
      const result = await app.execute('entityIds' in input
        ? {id:'sketch.change',payload:input} : {id:'sketch.shape',payload:input});
      if (result.ok && input.mode==='sketch.autoFinish') return finish();
      if (!result.ok || !result.changed) throw new Error(result.error?.message ?? 'Изменений нет');
      setActiveCommand(id=>id===activeCommand ? null : id);
      setNotice(result.warnings?.join(' · ') || 'Построение завершено');
    },
  };
  function workspaceHasBody(){
    const doc=ctx.app.getDocument();
    return doc.kind==='part'&&doc.features.length>0;
  }
}

export type ShapeTool = ReturnType<typeof useShapeTool>;
export const ShapeToolContext = createContext<ShapeTool | undefined>(undefined);

export function shapeBindings(workspace: PartSketchWorkspace, mode: string, close:()=>void): CadUiActionBindings {
  const {activeWorkspace,sketch,activeCommand,shape} = workspace;
  const required = (id: SketchShape|SketchChange|SurfaceMode) => twoLines(id) ? 2 : id==='constraint.polygon'?3 :
    id==='sketch.toSpline'?2:id==='sketch.stretch'||id==='sketch.autoDatum'?1:
    id==='sketch.arcTangent' || id==='sketch.mirror' ? 1 :
    id==='sketch.circleTan2' ? 2 : id==='sketch.circleTan3' ? 3 : 0;
  const lines = sketch?.entities.filter(entity=>entity.type==='line').length ?? 0;
  const modes=[...Object.keys(shapeSteps) as SketchShape[],...sketchChanges,...surfaceModes];
  return Object.fromEntries(modes.map(id=>{
    const disabledReason = (mode!=='kompas' && mode!=='fusion') || activeWorkspace!=='sketch' || !sketch
      ? 'Откройте эскиз в КОМПАС или Fusion'
      : activeCommand && !shape.active ? 'Завершите текущую команду'
      : (isProjection(id)||spatialCurve(id)&&!shape.surfaces.length)&&!shape.hasBody?'Постройте тело и откройте эскиз на его плоскости'
      : spatialCurve(id)&&id!=='sketch.isoCurve'&&!(id==='sketch.intersectionCurve'&&shape.surfaces.length)&&!sketch.entities.length?'Постройте кривую эскиза'
      : lines<required(id) ? 'Недостаточно отрезков в эскизе'
      : id==='constraint.smooth'&&sketch.entities.filter(e=>e.type==='arc').length<2?'Постройте две дуги для соединения G2'
      : changesSketch(id) && sketch.entities.length<(id==='sketch.split'||id==='sketch.mirror'?2:1)
        ? 'Сначала постройте геометрию эскиза' : undefined;
    return [id,{enabled:!disabledReason,disabledReason,checked:activeCommand===id,execute:()=>{
      if (disabledReason) return;
      close();
      if (id===activeCommand) shape.cancel(); else shape.begin(id);
    }}];
  }));
}
