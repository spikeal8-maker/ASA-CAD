import type { CadPartDocument } from './document';
import type { CadFeatureId, CadSketchEntityId, CadSketchId, CadStableReferenceId } from './ids';
import { isProjection, spatialCurve, type SketchProjection, type SurfaceMode } from './sketchShapes';
import type { CadPoint3 as V } from './sketchWorkplane';

export type Box2 = [number,number,number,number];
export type ProjectionInput = {
  owner:CadFeatureId;
  mesh?:string;
  option:boolean;
  analytic?:boolean;
  subset:boolean;
  box:Box2;
};
export type ProjectionLink = ProjectionInput & {
  id:string;
  mode:SketchProjection;
  outputs:CadSketchEntityId[];
  /** The complete projected body at selection time, before filtering the pick. */
  edgeCounts?:[number,number,number];
  /** Outer-to-inner index and number of coaxial boundaries at pick time. */
  rims?:[CadSketchEntityId,number,number][];
  construction:boolean;
};
export type FaceKey = {mesh:string;center:V;normal?:V;side?:1|-1};
export type SpatialLink = {
  sketchId:CadSketchId;
  mode:SurfaceMode;
  owner?:CadFeatureId;
  surface?:CadStableReferenceId;
  face?:FaceKey;
  entity?:CadSketchEntityId;
  ratio:number;
  v:boolean;
  branch:V;
  branches:number;
};

const vector=(v:unknown,n=3)=>Array.isArray(v)&&v.length===n&&v.every(Number.isFinite);
const key=(v:unknown)=>typeof v==='string'&&v.length>0&&v.length<=256;

export function validateProjectionLinks(doc:CadPartDocument){
  const used=new Set<string>();
  const checkOwner=(owner:CadFeatureId|undefined)=>{
    const i=doc.features.findIndex(f=>f.id===owner&&!f.suppressed);
    if(i<0)throw Error('Исходная операция проекции недоступна. Сначала разорвите связь');
    return i;
  };
  for(const s of doc.sketches){
    if(s.projections===undefined)continue;
    if(!Array.isArray(s.projections)||s.projections.length>128)throw Error('Допустимо до 128 проекций в эскизе');
    const edges=new Map(s.entities.map(e=>[e.id,e]));
    const derived=new Set(s.patterns?.flatMap(p=>p.copies));
    for(const p of s.projections){
      if(!p||!isProjection(p.mode)||!key(p.id)||used.has(p.id)||!key(p.owner)||
        (p.analytic!==undefined&&typeof p.analytic!=='boolean')||(p.mesh!==undefined&&!key(p.mesh))||!vector(p.box,4)||p.box[0]>p.box[2]||p.box[1]>p.box[3]||
        [p.option,p.subset,p.construction].some(b=>typeof b!=='boolean')||
        !Array.isArray(p.outputs)||!p.outputs.length||p.outputs.length>512)
        throw Error('Проверьте параметры связи проекции');
      if(p.edgeCounts!==undefined&&(!vector(p.edgeCounts)||p.edgeCounts.some(n=>!Number.isSafeInteger(n)||n<0)||
          p.edgeCounts.reduce((a,b)=>a+b,0)<p.outputs.length))
        throw Error('Проверьте состав исходной проекции');
      if(p.rims!==undefined&&(!Array.isArray(p.rims)||p.rims.length>p.outputs.length||
        p.rims.some(r=>!Array.isArray(r)||r.length!==3||!p.outputs.includes(r[0])||
          !Number.isInteger(r[1])||!Number.isInteger(r[2])||r[1]<0||r[2]<=r[1]||r[2]>512)))
        throw Error('Проверьте границы отверстия в проекции');
      used.add(p.id);
      const at=checkOwner(p.owner);
      if(doc.features.slice(0,at+1).some(f=>Object.values(f.parameters).includes(s.id)))
        throw Error('Проекция зависит от этого же эскиза. Создайте новый эскиз или снимите «Связать с моделью»');
      for(const id of p.outputs){
        const e=edges.get(id);
        if(derived.has(id)||!e||!p.analytic&&e.type!=='line'||e.data.role!==p.mode||!!e.data.construction!==p.construction)
          throw Error('Сначала разорвите связь проекции с моделью');
        derived.add(id);
      }
    }
  }
  for(const c of doc.constructions??[]){
    if(c.link===undefined)continue;
    const a=c.link;
    if(c.tool!=='chain'||!a||!spatialCurve(a.mode)||typeof a.v!=='boolean'||!(a.ratio>0&&a.ratio<1)
      ||!Number.isFinite(a.ratio)||!vector(a.branch)||!Number.isInteger(a.branches)||a.branches<1||a.branches>30000)
      throw Error('Проверьте параметры пространственной кривой');
    const sketch=doc.sketches.find(s=>s.id===a.sketchId);
    if(!sketch||((a.mode==='sketch.projectSurface'||(!a.surface&&a.mode==='sketch.intersectionCurve'))&&
      !sketch.entities.some(e=>e.id===a.entity)))throw Error('Исходная кривая используется в построении «'+c.name+'»');
    if(a.surface!==undefined){
      if(!key(a.surface)||a.face!==undefined||!doc.constructions?.some(o=>o.id===a.surface&&o.tool!=='chain'))
        throw Error('Поверхность используется в построении «'+c.name+'»');
    }else{
      checkOwner(a.owner);
      if(a.face===undefined?a.mode!=='sketch.intersectionCurve':
        !a.face||!key(a.face.mesh)||!vector(a.face.center)||(a.face.side!==undefined&&Math.abs(a.face.side)!==1)||(a.face.normal!==undefined&&!vector(a.face.normal)))
        throw Error('Проверьте выбранную грань');
    }
    if(a.owner!==undefined)checkOwner(a.owner);
  }
}
