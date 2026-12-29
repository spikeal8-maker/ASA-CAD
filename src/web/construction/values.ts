import type {Geometry} from '../../contracts/construction/geometry';
import {add,length,scale,sub,unit,xyz,type FieldKind,type V} from '../../contracts/construction/geometry';
import type {CadPartDocument} from '../../contracts/document';
import type {CadViewportPick} from '../../contracts/render';
import {getFusionMeasureHost} from '../fusion/FusionMeasureState';
import {sketchPlaneFrame} from '../../contracts/sketchWorkplane';

const pair=(a:V,b:V)=>xyz(a)+'; '+xyz(b);
export function sourceValue(g:Geometry,kind:FieldKind){
  if(g.plane&&kind==='plane')return pair(g.plane.origin,g.plane.normal);
  if(g.axis&&kind==='line')return pair(g.axis[0],add(g.axis[0],g.axis[1]));
  if(kind==='direction'&&(g.plane||g.axis))return xyz(g.plane?.normal??g.axis![1]);
  if(kind==='path'&&g.paths[0]?.length>1&&g.paths[0].length<=128)return g.paths[0].map(xyz).join('; ');
  if(kind==='line'&&g.paths[0]?.length===2)return pair(g.paths[0][0],g.paths[0][1]);
  if((kind==='point'||kind==='vertex')&&g.points?.length===1)return xyz(g.points[0]);
}
export const pickMode=(kind:FieldKind)=>['circle','line','vertex'].includes(kind)?'edge':'face';
export const hints:Partial<Record<FieldKind,string>>={
  point:'X Y Z',direction:'X Y Z',plane:'Точка XYZ и нормаль XYZ через ;',line:'Начало XYZ и конец XYZ через ;',
  path:'Точки XYZ через ;',circle:'Центр XYZ и точка XYZ через ;',vertex:'Укажите ребро рядом с вершиной',
};

export async function readPick(doc:CadPartDocument,p:CadViewportPick,kind:FieldKind){
  if(kind==='point'||kind==='path')return xyz(p.point);
  const host=getFusionMeasureHost();
  if(!host||host.app.getDocument()!==doc)throw Error('Повторите выбор на текущей модели');
  const result=await host.adapter.measure(doc,{kind:p.kind==='edge'?'solid-edge':'solid-face',point:p.point});
  if(result.kind==='solid-face'){
    const {centroid,axis,surf}=result.signature;
    if(surf==='plane'&&axis){
      if(kind==='direction')return xyz(axis);
      if(kind==='plane')return pair(centroid,axis);
    }
    throw Error('Выберите плоскую грань');
  }
  if(result.kind==='solid-edge'){
    const {mid,axis,curve,radius,length:len}=result.signature;
    if(curve==='line'&&axis){
      const offset=scale(unit(axis),len/2),a=sub(mid,offset),b=add(mid,offset);
      if(kind==='line')return pair(a,b);
      if(kind==='vertex')return xyz(length(sub(p.point,a))<length(sub(p.point,b))?a:b);
      if(kind==='direction')return xyz(axis);
    }
    if(kind==='circle'&&radius&&axis&&Math.abs(len-2*Math.PI*radius)<1e-5){
      const frame=sketchPlaneFrame(axis,mid);
      return pair(mid,add(mid,scale(frame.u,radius)));
    }
  }
  throw Error(kind==='circle'?'Выберите полное круглое ребро':'Выберите прямолинейное ребро');
}
