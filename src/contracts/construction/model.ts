import type {CadRenderModel,CadRenderMesh} from '../render';
import {cross,dot,sub,unit,num,dir,Values,type Geometry,type V,type Tools} from './geometry';
import {distance} from './annotations';

// Compare adjacent facet orientation after welding split face vertices.
// Only the view direction is persisted. Re-evaluate on every committed model.
function contour({positions:p,indices}:CadRenderMesh,n:V) {
  const edges=new Map<string,{line:V[];side:number}>();
  const point=(i:number):V=>[p[3*i],p[3*i+1],p[3*i+2]];
  const key=(a:V)=>a.map(v=>Math.round(v*1e6)).join(',');
  const lines:V[][]=[];
  if(indices.length>1200000)throw Error('Для очерка упростите сетку до 400 000 треугольников');
  for(let i=0;i<indices.length;i+=3){
    const tri=[point(indices[i]),point(indices[i+1]),point(indices[i+2])];
    const d=dot(cross(sub(tri[1],tri[0]),sub(tri[2],tri[0])),n);
    if(Math.abs(d)<1e-10)continue;
    const ids=tri.map(key);
    for(let j=0;j<3;j++){
      const k=(j+1)%3,a=ids[j],b=ids[k],id=a<b?a+'|'+b:b+'|'+a,prior=edges.get(id);
      if(!prior)edges.set(id,{side:d,line:[tri[j],tri[k]]});
      else{
        edges.delete(id);
        if(d*prior.side<0)lines.push(prior.line);
      }
    }
  }
  // An edge-on band (box sides) contributes both boundary loops.
  for(const entry of edges.values())if(entry.side>0)lines.push(entry.line);
  return lines;
}
export function fromModel(tool:string,f:Values,model:Pick<CadRenderModel,'bounds'|'meshes'>):Geometry{
  if(tool==='outlineBody'){
    const n=unit(f.v(0));
    return {paths:model.meshes.flatMap(m=>contour(m,n))};
  }
  const {minX:x,minY:y,minZ:z,maxX:X,maxY:Y,maxZ:Z}=model.bounds;
  const h=f.pos(0),d:Geometry[]=[];
  if(X>x)d.push(distance([x,y,z],[X,y,z],-h));
  if(Y>y)d.push(distance([X,y,z],[X,Y,z],-h));
  if(Z>z)d.push(distance([x,y,z],[x,y,Z],-h));
  return {paths:d.flatMap(g=>g.paths),tips:d.flatMap(g=>g.tips!),labels:d.flatMap(g=>g.labels!)};
}
const gap=num('Вынос от габарита, мм',8);
// The model is provided by the viewport, never persisted as a copy.
const empty=(v:Values)=>{v.pos(0);return {paths:[]};};
export const modelTools:Tools={
  outlineBody:{title:'Линия очерка',fields:[dir('Направление наблюдения')],build:f=>{unit(f.v(0));return {paths:[]};}},
  dimensions:{title:'Производные размеры',fields:[gap],build:empty},
  placeDimensions:{title:'Разместить производные размеры',fields:[gap],build:empty},
};
