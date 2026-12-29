import { supportFrame, type Construction } from '../contracts/construction';
import { surfaceCurves,supportsSurface } from '../contracts/construction/surfaceCurves';
import { length,sub,dot,xyz,type V } from '../contracts/construction/geometry';
import type { CadPartDocument } from '../contracts/document';
import type { FaceKey,SpatialLink } from '../contracts/projectionLinks';
import type { CadRenderModel } from '../contracts/render';
import type { CadSketch, CadSketchEntity } from '../contracts/sketch';
import type { SurfaceMode } from '../contracts/sketchShapes';
import { originPlaneFrame,planeFramePoint,type CadSketchPlaneFrame as Frame } from '../contracts/sketchWorkplane';
import { sampleEntity,facesOf,surfacePaths,type Face } from './SketchSurfaceCurves';

export function linkFrame(doc:CadPartDocument,s:CadSketch,model?:CadRenderModel){
  const key=s.support;
  if(key==='XY'||key==='XZ'||key==='YZ')return originPlaneFrame(key as 'XY'|'XZ'|'YZ');
  const ref=doc.stableReferences.find(r=>r.id===key);
  const frame=(ref&&supportFrame(doc,ref))??model?.sketchPlanes?.[key];
  if(!frame)throw Error('Не найдена опорная плоскость эскиза «'+s.name+'»');
  return frame;
}

function extents(points:V[]){
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
  for(const p of points)for(let i=0;i<3;i++){
    lo[i]=Math.min(lo[i],p[i]);hi[i]=Math.max(hi[i],p[i]);
  }
  return {lo,hi};
}
function anchor(points:V[],box:ReturnType<typeof extents>):V{
  const {lo,hi}=extents(points);
  const value=(i:number)=>((lo[i]+hi[i])/2-box.lo[i])/(box.hi[i]-box.lo[i]||1);
  return [value(0),value(1),value(2)];
}
export const branchKey=(paths:V[][],path:V[])=>anchor(path,extents(paths.flat()));

function meshBounds(body:CadRenderModel,mesh:string){
  const m=body.meshes.find(m=>m.meshId===mesh);
  if(!m)throw Error('Исходное тело кривой недоступно');
  const p=m.positions;
  return extents(Array.from({length:p.length/3},(_,i):V=>[p[i*3],p[i*3+1],p[i*3+2]]));
}
export function faceKey(body:CadRenderModel,face:Face):FaceKey{
  return {mesh:face.mesh,...face.side?{side:face.side}:{},center:anchor(face.triangles.flat(),meshBounds(body,face.mesh)),
    ...face.flat?{normal:face.frame.normal}:{}};
}

function closest<T>(list:T[],target:V,point:(a:T)=>V,what:string){
  const sorted=list.map(item=>({item,d:length(sub(target,point(item)))})).sort((a,b)=>a.d-b.d);
  if(!sorted.length||sorted[0].d>.15||sorted[1]&&sorted[1].d-sorted[0].d<1e-5)
    throw Error(what+' изменилась или неоднозначна. Укажите её заново');
  return sorted[0].item;
}

export function sheetPaths(item:Construction,mode:SurfaceMode,frame:Frame,entity:CadSketchEntity|undefined,
  ratio:number,v:boolean){
  if(!supportsSurface(item))throw Error('Выберите поверхность с параметрами U и V');
  if(mode==='sketch.isoCurve')return surfaceCurves(item,{kind:'iso',axis:v?'v':'u',parameter:ratio});
  if(mode==='sketch.intersectionCurve')return surfaceCurves(item,{kind:'intersect',origin:frame.origin,normal:frame.normal});
  if(!entity)throw Error('Укажите кривую для проецирования');
  const points=entity.type==='line'?Array.from({length:65},(_,i):V=>{
    const {from:a,to:b}=entity.data;
    return planeFramePoint(frame,[a[0]+(b[0]-a[0])*i/64,a[1]+(b[1]-a[1])*i/64]);
  }):sampleEntity(entity).map(p=>planeFramePoint(frame,p));
  return surfaceCurves(item,{kind:'project',points,direction:frame.normal});
}

export function refreshSpatial(part:CadPartDocument,link:SpatialLink,model:CadRenderModel|undefined,
  s:CadSketch){
  const frame=linkFrame(part,s,model),entity=s.entities.find(e=>e.id===link.entity);
  let paths:V[][];
  if(link.surface){
    const sheet=part.constructions?.find(o=>o.id===link.surface);
    if(!sheet)throw Error('Укажите исходную поверхность');
    paths=sheetPaths(sheet,link.mode,frame,entity,link.ratio,link.v);
  }else{
    if(!model)throw Error('Не найдено тело проекции');
    let faces=facesOf(model);
    const key=link.face;
    if(key){
      const box=meshBounds(model,key.mesh);
      const possible=faces.filter(f=>f.mesh===key.mesh&&f.side===key.side&&(key.normal?f.flat&&dot(f.frame.normal,key.normal)>.99999:!f.flat));
      faces=[closest(possible,key.center,f=>anchor(f.triangles.flat(),box),'Грань')];
    }
    paths=surfacePaths(link.mode,faces,frame,entity,link.ratio,link.v);
  }
  if(paths.length!==link.branches)throw Error('Изменилось число ветвей пересечения. Выберите ветвь заново');
  const box=extents(paths.flat());
  const path=paths.length===1?paths[0]:closest(paths,link.branch,p=>anchor(p,box),'Ветвь');
  if(path.length>128||path.length<2)throw Error('Кривая должна содержать от 2 до 128 узлов');
  link.branch=anchor(path,box);
  return [path.map(xyz).join('; ')];
}
