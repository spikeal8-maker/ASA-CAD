import type {ConstructionChange} from '../../contracts/construction';
import type {CadCommandResult} from '../../contracts/commands';
import type {CadPartDocument} from '../../contracts/document';
import {objectsOf} from '../../contracts/objects';
import {cross,dot,identity,minus,type V3} from '../../contracts/spatial';
import {sketchPlaneFrame} from '../../contracts/sketchWorkplane';
import {worldFacets} from '../MeshOperations';
import {clipMesh,meshPlane} from '../MeshPlane';
import {applySketchGrowthCommand} from './SketchCommandHandlers';

type Create=(part:CadPartDocument,change:ConstructionChange)=>CadCommandResult;
/** Snapshot the section in one undo frame with an ordinary editable support
 * plane, line segments and coincidence constraints owned by the core. */
export function meshSection(part:CadPartDocument,change:Extract<ConstructionChange,{op:'meshSection'}>,create:Create){
  const item=objectsOf(part)?.find(i=>i.id===change.source);
  const {axis,offset}=change;
  if(!item||item.hidden||item.locked||item.shape?.cut||![0,1,2].includes(axis))throw Error('Проверьте выбранное тело и плоскость');
  const source=worldFacets(item),level=meshPlane(source,axis,offset);
  const {profile}=clipMesh(source,axis,level,-1),n=profile.length;
  const normal=identity[axis];
  const frame=sketchPlaneFrame(normal,profile[0]);
  const points=profile.filter((p,i)=>{
    const a=minus(p,profile[(i+n-1)%n]),b=minus(profile[(i+1)%n],p);
    return Math.hypot(...cross(a,b))>1e-8*Math.hypot(...a)*Math.hypot(...b);
  }).map(p=>{
    const d=minus(p,[...frame.origin]);
    return [dot(frame.u as V3,d),dot(frame.v as V3,d)] as [number,number];
  });
  if(points.length<3||points.length>255)throw Error('В сечении требуется от 3 до 255 вершин');
  const copy=structuredClone(part);
  create(copy,{op:'create',tool:'plane',name:'Сечение · '+item.name.slice(0,43),values:['0 0 0; '+normal.join(' '),String(level)]});
  const plane=copy.constructions!.at(-1)!;
  plane.hidden=true;
  const created=create(copy,{op:'sketch',id:plane.id});
  const sketchId=copy.sketches.at(-1)!.id;
  const lines=applySketchGrowthCommand(copy,{id:'sketch.shape',payload:{sketchId,mode:'sketch.polyline',points:[...points,points[0]]}});
  if(!lines.ok)throw Error(lines.error?.message??'Не удалось построить контур сечения');
  const result=applySketchGrowthCommand(copy,{id:'sketch.finish',payload:{sketchId}});
  if(!result.ok)throw Error(result.error?.message??'Не удалось завершить эскиз сечения');
  part.constructions=copy.constructions;
  part.stableReferences=copy.stableReferences;
  part.sketches=copy.sketches;
  part.constraints=copy.constraints;
  return created;
}
