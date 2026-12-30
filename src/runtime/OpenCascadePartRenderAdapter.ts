import { circularEdges, revolvedFaces } from './OpenCascadeCircularEdges';
import { resolveSketchReferenceFrame } from './OpenCascadeReferenceResolver';
import type { CadSketchPlaneFrame } from '../contracts/sketchWorkplane';
import type { CadDocument } from '../contracts/document';
import type {
  CadRenderFaceGroup,
  CadRenderModel, CadRenderMesh,
  CadRenderModelProvider,
} from '../contracts/render';
import { shapeBounds } from './ShapeAnalysis';
import { isolatedMaterials } from './IsolatedMaterials';
import {stepBounds,writeStep} from './StepExchange';
import {writeSurfaceStep,writeShellStep} from './OpenCascadeSheet';
import type {StepSource} from '../contracts/importedBody';
import {objectsOf} from '../contracts/objects';
import {partColor,visibleObjects} from '../contracts/partColor';
import { OccConverter } from '../../vendor/toubkal/src/services/OccConverter';
import type { OpenCascadePartRuntime } from './OpenCascadePartRuntime';

interface OpenCascadeRuntimeInternals {
  oc: any;
  finalShape: any | null;
  featureShapes: ReadonlyMap<string, any>;
}

interface RenderCacheEntry {
  runtimeRevision: number;
  deflection: number;
  relTol: number | undefined;
  model: CadRenderModel;
}

/**
 * Render-time chord quality of the DISPLAY triangulation only. The size-relative
 * 0.008 floor visibly faceted Ø90-class cylinders (~15 segments); 0.002 keeps the
 * silhouette smooth while B-Rep geometry, exact bounds and volumes stay untouched
 * (bounds come from BRepBndLib.AddOptimal with triangulation disabled). Deliberately
 * NOT tier-gated: the owner visual contract judges the acceptance surface (software
 * GL included), and product parts are small enough that the finer mesh stays cheap.
 */
const RENDER_RELATIVE_CHORD_TOLERANCE = 0.002;

/**
 * M2 presentation adapter. Native OpenCascade and Three.js objects stay inside
 * this runtime layer; callers receive only ASA IDs plus structured-cloneable
 * typed arrays.
 *
 * OpenCascadePartRuntime intentionally kept its M1 public contract minimal. The
 * adapter therefore reads the two runtime-owned fields it needs in one isolated
 * place instead of exposing native shapes through the public product API.
 */
export class OpenCascadePartRenderAdapter implements CadRenderModelProvider {
  private objects=new WeakMap<object,{deflection:number;mesh:CadRenderMesh}>();
  private cache: RenderCacheEntry | null = null;

  constructor(private readonly runtime: OpenCascadePartRuntime) {}

  async inspectStep(source:StepSource){
    return stepBounds((this.runtime as unknown as OpenCascadeRuntimeInternals).oc,source);
  }

  surfaceShell(items:import('../contracts/construction/parametric').SheetData[],solid:boolean){
    return writeShellStep((this.runtime as unknown as OpenCascadeRuntimeInternals).oc,items,solid);
  }
  surfaceStep(tool:string,values:string[],second?:import('../contracts/construction/parametric').SheetData){
    return writeSurfaceStep((this.runtime as unknown as OpenCascadeRuntimeInternals).oc,tool,values,second);
  }

  exportStep(doc:Readonly<CadDocument>,ids:string[]){
    const {oc,finalShape,featureShapes}=this.runtime as unknown as OpenCascadeRuntimeInternals;
    if(!finalShape||doc.kind!=='part'||doc.units!=='mm'||!ids.length)throw Error('Для STEP нужна деталь в миллиметрах');
    const entries=this.runtime.objects.entries;
    const active=doc.features.filter(f=>!f.suppressed);
    const previous=active.at(-2);
    const body=doc.bodies.find(b=>b.visible)??doc.bodies[0];
    const shapes=active.at(-1)?.type==='objects'?ids.map(id=>
      previous&&body?.id===id?featureShapes.get(previous.id):entries.find(e=>e.id===id&&!e.tool)?.shape):[finalShape];
    if(shapes.some(s=>!s)||shapes.length!==ids.length)throw Error('Модель изменилась. Повторите экспорт.');
    return writeStep(oc,shapes);
  }

  getRenderModel(
    document: Readonly<CadDocument>,
    options: { deflection?: number } = {},
  ): CadRenderModel | null {
    if (document.kind !== 'part') return null;

    const analysis = this.runtime.getLastAnalysis();
    if (!analysis) return null;

    const deflection = options.deflection ?? 0.1;
    const relTol = RENDER_RELATIVE_CHORD_TOLERANCE;
    if (
      this.cache?.runtimeRevision === analysis.runtimeRevision &&
      this.cache.deflection === deflection &&
      this.cache.relTol === relTol
    ) {
      return this.cache.model;
    }

    const internals = this.runtime as unknown as OpenCascadeRuntimeInternals;
    if (!internals.oc || !internals.finalShape) return null;

    const part=document;
    const active=part.features.filter(f=>!f.suppressed);
    const index=active.findIndex(f=>f.type==='objects');
    const separate=index>=0&&index===active.length-1;
    const sources=this.runtime.objects.entries;
    const mixed=!separate&&index>=0;
    const stock=mixed?sources.filter(s=>!s.tool):[];
    // Keep the upstream feature as an independent solid in the source view.
    // The result view must contain only the final shape after downstream cuts.
    const base=index>0?[{id:'',shape:internals.featureShapes.get(active[index-1].id),tool:false}]:[];
    const reuse=stock.length===1&&!base.length;
    const parts=separate?[...base,...sources]:[{id:'',shape:internals.finalShape,tool:false},
      ...mixed?[...base,...sources.filter(s=>s.tool||!reuse)]:[]];
    const bounds={...analysis.bounds};
    const sourceFeature = [...part.features].reverse().find((feature) => !feature.suppressed);
    const body = part.bodies.find((item) => item.visible) ?? part.bodies[0];
    const material:CadRenderMesh[]=[],objectTools:CadRenderMesh[]=[],editable:CadRenderMesh[]=[];
    for(const entry of parts) {
      const upstream=entry===base[0];
      const meshes=entry.tool?objectTools:mixed&&(entry.id||upstream)?editable:material;
      const cached=this.objects.get(entry.shape);
      if(cached && cached.deflection===deflection){meshes.push({...cached.mesh,bodyId:body?.id,sourceFeatureId:sourceFeature?.id});continue;}
      const geometry=OccConverter.shapeToThreeGeometry(internals.oc,entry.shape,deflection,relTol);
      try {
        const position = geometry.getAttribute('position');
        const normal = geometry.getAttribute('normal');
        const index = geometry.getIndex();
        if (!position || !normal || !index) return null;

        const rawGroups = Array.isArray(geometry.userData.faceGroups)
          ? geometry.userData.faceGroups as Array<{ start: number; count: number; face: number }>
          : [];
        const faceGroups: CadRenderFaceGroup[] = rawGroups.map((group) => ({
          start: group.start,
          count: group.count,
          faceIndex: group.face,
        }));

        const circles=meshes===material&&faceGroups.length<512?circularEdges(internals.oc,entry.shape):[];
        if(circles.length)revolvedFaces(internals.oc,entry.shape,faceGroups);
        const mesh:CadRenderMesh={
          ...circles.length?{circles}:{},
          ...(part.features.some(f=>!f.suppressed&&f.type==='edit-faces'&&
            ['split','silhouette'].includes(String(f.parameters.operation)))&&{splitSeams:true}),
          ...(entry.id||upstream?{objectBounds:shapeBounds(internals.oc,entry.shape)}:{}),
          meshId:entry.id||String(body?.id??sourceFeature?.id??document.documentId),
          bodyId: body?.id,
          sourceFeatureId: sourceFeature?.id,
          positions: Float32Array.from(position.array as ArrayLike<number>),
          normals: Float32Array.from(normal.array as ArrayLike<number>),
          indices: Uint32Array.from(index.array as ArrayLike<number>),
          faceGroups,
        };
        if(entry.id)this.objects.set(entry.shape,{deflection,mesh});
        meshes.push(mesh);
      } finally { geometry.dispose(); }
    }
    // Appearance changes can reuse a cached shape. Resolve colour outside
    // the geometry cache so undo and repaint cannot inherit an older tint.
    const isolated=!base.length&&stock.length>1&&isolatedMaterials(internals.oc,internals.finalShape,material[0],editable);
    if(isolated)material.splice(0,1,...isolated);
    const styles=separate||mixed?visibleObjects(objectsOf(part)!):undefined;
    for(const mesh of material){
      const color=base.length?styles?.get(mesh.meshId)?.color??partColor(part):
        separate||isolated?styles?.get(mesh.meshId)?.color:partColor(part)??styles?.values().next().value?.color;
      if(color)mesh.color=color;
    }
    // Reuse the final tessellation for direct manipulation. Measure the
    // generator, not the height added by a boss or removed by a cut.
    if(reuse)editable.push({...material[0],meshId:stock[0].id,
      objectBounds:shapeBounds(internals.oc,stock[0].shape)});
    // Keep the current planes of upstream features, even after further cuts
    // have split the faces or changed their indices in the displayed mesh.
    const sketchPlanes: Record<string, CadSketchPlaneFrame | null> = Object.create(null);
    for (const sketch of part.sketches) {
      const key = sketch.support;
      if (key === 'XY' || key === 'XZ' || key === 'YZ' || key in sketchPlanes) continue;
      try {
        sketchPlanes[key] = resolveSketchReferenceFrame(internals.oc, part, sketch, internals.featureShapes);
      } catch {
        // An orphan sketch can remain in a document. Never show it over an unrelated face.
        sketchPlanes[key] = null;
      }
    }
    const model={...(Object.keys(sketchPlanes).length ? {sketchPlanes} : {}),runtimeRevision:'occ-'+analysis.runtimeRevision,bounds,meshes:material,
      ...(mixed?{objectDisplay:{meshes:editable,sourcesOnly:!reuse,isolated:!!isolated}}:{}),
      ...(objectTools.length?{objectTools}:{})};
    this.cache = { runtimeRevision: analysis.runtimeRevision, deflection, relTol, model };
    return model;
  }
}
