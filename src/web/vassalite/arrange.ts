import { createCadId } from '../../contracts/ids';
import type { Item, Join } from '../../contracts/objects';
import { architectureKinds, heightOf, polygon, round } from '../../contracts/primitive';

export const fresh=()=>String(createCadId('object'));
export type Axis='x'|'y'|'z';
export type Vector=Record<Axis,number>;
type Bounds=Record<Axis,[number,number]>;
export type Measurements=Map<string,Bounds>;
export function measurements(model:import('../../contracts/render').CadRenderModel|null) {
  const values:Measurements=new Map();
  for(const mesh of [...model?.meshes??[],...model?.objectTools??[]]){
    const b=mesh.objectBounds;
    if(b)values.set(mesh.meshId,{x:[b.minX,b.maxX],y:[b.minY,b.maxY],z:[b.minZ,b.maxZ]});
  }
  return values;
}
const clean=(v:number)=>+v.toFixed(6);
export function extent(item:Item,exact:Measurements):Bounds {
  const resolved=exact.get(item.id);
  if(resolved)return resolved;
  if(item.children) {
    const bodies=item.children.filter(c=>!c.shape?.cut);
    return bounds(item.mode==='group'||!bodies.length?item.children:bodies,exact,item.mode==='common');
  }
  const p=item.shape;
  let xs:number[],ys:number[];
  if(round(p.kind)){
    xs=ys=[-p.width/2,p.width/2];
  }else{
    const pts=polygon(architectureKinds.some(kind=>kind===p.kind)?{...p,kind:'box'}:p);
    xs=pts.map(v=>v[0]);ys=pts.map(v=>v[1]);
  }
  return {x:[p.x+Math.min(...xs),p.x+Math.max(...xs)],y:[p.y+Math.min(...ys),p.y+Math.max(...ys)],
    z:[item.z,item.z+heightOf(p)]};
}
export function bounds(items:Item[],exact:Measurements,common=false):Bounds {
  const boxes=items.map(item=>extent(item,exact));
  function span(axis:Axis):[number,number]{
    const low=boxes.map(b=>b[axis][0]),high=boxes.map(b=>b[axis][1]);
    return common?[Math.max(...low),Math.min(...high)]:[Math.min(...low),Math.max(...high)];
  }
  return {x:span('x'),y:span('y'),z:span('z')};
}
export const mid=(b:number[])=>(b[0]+b[1])/2;
export function pivot(items:Item[],exact:Measurements){
  const b=bounds(items,exact);
  return {x:clean(mid(b.x)),y:clean(mid(b.y)),z:clean(b.z[0])};
}
export function transform(item:Item,delta:Partial<Vector>,angle=0,origin={x:0,y:0},copy=false):Item{
  const id=copy?fresh():item.id;
  if(item.children)return {...item,id,children:item.children.map(c=>transform(c,delta,angle,origin,copy))};
  const p=item.shape,c=Math.cos(angle*Math.PI/180),s=Math.sin(angle*Math.PI/180);
  const x=p.x-origin.x,y=p.y-origin.y;
  return {...item,id,z:clean(item.z+(delta.z??0)),shape:{...p,
    x:clean(origin.x+x*c-y*s+(delta.x??0)),y:clean(origin.y+x*s+y*c+(delta.y??0)),angle:clean((p.angle+angle)%360)}};
}
export function align(items:Item[],axis:Axis,target:number,exact:Measurements){
  const ref=(span:number[])=>target===1?mid(span):target===0?span[0]:span[1];
  const point=ref(bounds(items,exact)[axis]);
  return items.map(item=>transform(item,{[axis]:point-ref(extent(item,exact)[axis])}));
}
export function join(children:Item[],mode:Join,name:string):Item {
  return {id:fresh(),name,mode,color:(children.find(c=>!c.shape?.cut)??children[0]).color,children};
}
export function paint(item:Item,color:string):Item{
  return item.children?{...item,color,children:item.children.map(child=>paint(child,color))}:{...item,color};
}
export function appearances(items:Item[],selected:string[]){
  const result=new Map<string,{root:string;color:string;hidden:boolean;alpha:number;selected:boolean}>();
  for(const root of items){
    function visit(item:Item,hidden:boolean,transparent:boolean){
      hidden=hidden||!!item.hidden;
      transparent=transparent||!!item.transparent;
      if(item.children&&item.mode==='group')item.children.forEach(child=>visit(child,hidden,transparent));
      else result.set(item.id,{root:root.id,color:item.shape?.cut?'#97a3b0':item.color,hidden,
        alpha:(item.shape?.cut||transparent) ? .38 : 1,selected:selected.includes(root.id)});
    }
    visit(root,false,false);
  }
  return result;
}

/** Reflect across a vertical plane through the selection, or resize about its base centre. */
export function reshape(item:Item,center:Vector,factor:number,mirror?:'x'|'y'):Item{
  if(item.children)return {...item,children:item.children.map(c=>reshape(c,center,factor,mirror))};
  const p=item.shape;
  const scale=(n:number)=>clean(n*factor);
  const x=center.x+scale(p.x-center.x)*(mirror==='x'?-1:1);
  const y=center.y+scale(p.y-center.y)*(mirror==='y'?-1:1);
  const z=center.z+scale(item.z-center.z);
  const angle=mirror?((mirror==='x'?0:180)-p.angle)%360:p.angle;
  return {...item,z,shape:{...p,x,y,angle,width:scale(p.width),height:scale(p.height),length:scale(p.length),
    wall:p.kind==='tube'||p.kind==='torus'?scale(p.wall):p.wall,
    ...(p.kind==='wedge'&&mirror?{flip:!p.flip}:{})}};
}

/** Only the object editor displays uncommitted hole tools and frames them with their targets. */
export function objectScene(model:import('../../contracts/render').CadRenderModel|null){
  if(!model?.objectTools?.length)return model;
  const bounds={...(model.meshes.length?model.bounds:model.objectTools[0].objectBounds!)};
  for(const mesh of model.objectTools){
    const b=mesh.objectBounds!;
    for(const k of ['minX','minY','minZ'] as const)bounds[k]=Math.min(bounds[k],b[k]);
    for(const k of ['maxX','maxY','maxZ'] as const)bounds[k]=Math.max(bounds[k],b[k]);
  }
  return {...model,bounds,meshes:[...model.meshes,...model.objectTools]};
}
