import type {CadPartDocument, CadStableReference} from '../document';
import type {CadSketchId,CadStableReferenceId} from '../ids';
import {cross,dot,length,type V,Values, type Geometry, type Tools} from './geometry';
import {datums} from './datums';
import {sheets} from './sheets';
import {solids} from './solids';
import {bodySections} from './sectionBody';
import {derived} from './derived';
import {fileTools} from './files';
import {curves} from './curves';
import {ruleTools} from './hardware';
import {modelTools,fromModel} from './model';
import type {CadRenderModel} from '../render';
import {annotations} from './annotations';
import {images} from './images';
import {readSurface,smoothValues} from './parametric';
import {geometryFor} from './surfaceMesh';
import {validateShells} from './seam';
import {validateBodyShells} from './bodyShell';

const groups=[images,ruleTools,modelTools,datums,curves,annotations,sheets,fileTools,derived,solids];
export const constructionTools:Tools=Object.assign({},...groups);
if(Object.keys(constructionTools).length!==groups.flatMap(Object.keys).length)
  throw Error('Одинаковые идентификаторы инструментов построения');
export const makesBody=(tool:string)=>Object.hasOwn(solids,tool);
export const actionId=(tool:string)=>['rib','loft','sweep'].includes(tool)?'part.'+tool:'part.datum.'+tool;
export const nativeConstructions:Record<string,string>=Object.fromEntries(
  Object.entries(constructionTools).filter(([,d])=>d.native).map(([k,d])=>[d.native!,actionId(k)]));
export const sketchAnnotations=new Set(['autoaxis','label','angularChain','chainDim','breakDim','arcLength','canvas','decal']);
import type { SpatialLink } from '../projectionLinks';
export type Construction={link?:SpatialLink;shellMate?:CadStableReferenceId;sketchId?:CadSketchId;id:CadStableReferenceId; tool:string; values:string[]; name:string; hidden?:boolean};
export type CanvasTrace={
  op:'trace';id?:CadStableReferenceId;sketchId?:CadSketchId;name:string;values:string[];
  /** Ordered image coordinates, normalized from the top left. */
  points:readonly import('../sketch').CadPoint2[];smooth:boolean;closed:boolean;height?:number;
};
export type ConstructionChange=
  | CanvasTrace
  | {op:'meshSection';source:string;axis:0|1|2;offset:number}
  | {op:'splitSurface';id:CadStableReferenceId;axis:'u'|'v';parameter:number}
  | {op:'shellSolid';id:CadStableReferenceId;body:import('../objects').Block;linked?:boolean}
  | {op:'shellSolid';id:CadStableReferenceId;linked:true;body?:undefined}
  | {op:'unlinkShell';id:CadStableReferenceId}
  | {op:'sewSurface';id:CadStableReferenceId;other:CadStableReferenceId;join:boolean;extra?:CadStableReferenceId[];peel?:boolean}
  | {op:'create'; link?:SpatialLink; sketchId?:CadSketchId; tool:string; values:string[]; name:string; target?:string; partner?:string}
  | {op:'edit'; item:Construction}
  | {op:'delete'|'sketch'; id:CadStableReferenceId};

export function construct(tool:string,values:string[],model?:CadRenderModel|null):Geometry {
  const d=Object.hasOwn(constructionTools,tool)?constructionTools[tool]:null;
  const imported=Object.hasOwn(fileTools,tool)||Object.hasOwn(images,tool);
  if(!d||!Array.isArray(values)||values.length!==d.fields.length&&!smoothValues(tool,values)&&
      !(bodySections(tool)&&values.length>=2&&values.length<=12)||
      values.some((s,i)=>typeof s!=='string'||!s.trim()||s.length>(imported&&!i?65536:8192))||values.join('').length>(imported?66560:24000))
    throw Error('Заполните все параметры построения');
  if(smoothValues(tool,values)){
    const {surface,tolerance}=readSurface(tool,values);
    return geometryFor(surface,tolerance);
  }
  const input=new Values(values);
  const g=d.build(input);
  if(Object.hasOwn(ruleTools,tool))return g;
  if(Object.hasOwn(modelTools,tool))return model?fromModel(tool,input,model):g;
  const points=[...g.paths.flat(),...g.tips?.flat()??[],...g.points??[],...g.labels?.map(l=>l[0])??[],...g.faces?.flat()??[]];
  if(!points.length||points.some(p=>p.some(v=>!Number.isFinite(v)||Math.abs(v)>1e7)))
    throw Error('Проверьте координаты построения');
  return g;
}

/** Only an actual sketch creates a stable reference. Auxiliary geometry alone
 * must never force a part to keep its last solid or count as a face pick. */
export function supportFrame(doc:Readonly<Pick<CadPartDocument,'constructions'>>,ref:CadStableReference){
  if(ref.semanticRole==='geometry'&&ref.locator?.kind==='construction'){
    // A public ASA Lab copy carries only geometric fields. Never include a
    // private construction name or reconstruct an unrelated orphan face.
    const {centroid,axis,pos}=ref.locator;
    const valid=(v:unknown):v is V=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
    if(!valid(centroid)||!valid(axis)||!valid(pos)||Math.abs(dot(axis,pos))>1e-7||
      Math.abs(length(axis)-1)>1e-7||Math.abs(length(pos)-1)>1e-7)throw Error('Неверные оси опорной плоскости');
    return {origin:centroid,normal:axis,u:pos,v:cross(axis,pos)};
  }
  if(ref.semanticRole!=='construction-plane')return;
  const item=doc.constructions?.find(o=>o.id===ref.id);
  if(!item||ref.locator?.kind!=='construction')throw Error('Не найдена опорная плоскость');
  const frame=construct(item.tool,item.values).plane;
  if(!frame)throw Error('Укажите плоскость для эскиза');
  return frame;
}
export function validateConstructions(doc:CadPartDocument){
  const list=doc.constructions??[];
  if(!Array.isArray(list)||list.length>256)throw Error('Допустимо до 256 вспомогательных объектов');
  const ids=new Set<string>();
  const sketches=new Set(doc.sketches.map(s=>s.id));
  let rasters=0;
  for(const item of list){
    if(!item||typeof item.id!=='string'||!/^ref_datum_[\w-]{1,100}$/.test(item.id)||ids.has(item.id)
      ||typeof item.name!=='string'||!item.name.trim()||item.name.length>96
      ||(item.hidden!==undefined&&typeof item.hidden!=='boolean'))throw Error('Проверьте имя и номер построения');
    if(item.sketchId!==undefined&&(!sketches.has(item.sketchId)||!sketchAnnotations.has(item.tool)))
      throw Error('Неверная связь с эскизом');
    if(makesBody(item.tool))throw Error('Тело должно быть частью модели');
    if(Object.hasOwn(images,item.tool)&&++rasters>8)throw Error('Допустимо до 8 растровых изображений на деталь');
    ids.add(item.id);
    const g=construct(item.tool,item.values);
    if(item.sketchId&&g.image?.corners.some(v=>Math.abs(v[2])>1e-6))
      throw Error('Изображение должно лежать в плоскости эскиза');
  }
  validateShells(list);
  validateBodyShells(doc);
  for(const ref of doc.stableReferences??[]){
    if(ref.semanticRole==='construction-plane')supportFrame(doc,ref);
    else if(ids.has(ref.id))throw Error('Построение совпало с другой опорой');
  }
}
