import type {Block,Item} from './objects';
import {apply,cross,dot,minus,orientation,plus,times,type V3} from './spatial';
import {checkPrimitive,type Primitive,type XY} from './primitive';
import {facetedCylinder} from './ShapeDetails';
import {remapPatternLinks} from './patternGuide';

/** A contact is expressed in the host's frame, independent of rendering or
 * topology indices. Nominal size survives a temporary reduction to fit. */
export type WallLink={host:string;azimuth:number;level:number;size?:XY};
export const circularWall=(p:Primitive)=>!p.cut&&!p.deform&&!facetedCylinder(p)&&(p.kind==='tube'||p.kind==='cylinder')&&
  (!p.independent||Math.abs(p.length-p.width)<1e-6);

export function wallContact(host:Block,point:V3):WallLink{
  const q=host.shape,[x,y,z]=orientation(q),v=minus(point,[q.x,q.y,host.z]);
  return {host:host.id,azimuth:Math.atan2(dot(v,y),dot(v,x)),level:Math.min(1,Math.max(0,dot(v,z)/q.height))};
}

export function followWall(p:Primitive,host:Block,link:WallLink){
  const q=host.shape,r=q.width/2;
  if(facetedCylinder(q))throw Error('Для связанной надписи верните 64 стороны цилиндра или снимите связь.');
  if(!circularWall(q))throw Error('Для связанной надписи нужен круглый профиль. Измените диаметр или снимите связь.');
  const [w,l]=link.size??[p.width,p.length];
  const bevel=q.bevel??0,available=q.height-2*bevel;
  if(available<.01)throw Error('Для надписи нужна боковая стенка. Уменьшите скос или снимите связь.');
  const k=Math.min(1,available/l,Math.PI*1.98*r/w);
  const width=w*k,length=l*k;
  const axes=orientation(q),axis=axes[2];
  const n=apply(axes,[Math.cos(link.azimuth),Math.sin(link.azimuth),0]);
  const h=Math.max(bevel+length/2,Math.min(q.height-bevel-length/2,link.level*q.height));
  const [x,y,z]=plus([q.x,q.y,host.z],plus(times(axis,h),times(n,r)));
  const wrapLink:WallLink={host:link.host,level:link.level,azimuth:link.azimuth};
  if(k<1)wrapLink.size=[w,l];
  const value:Primitive={...p,x,y,angle:0,basis:[cross(axis,n),axis,n],
    width,length,wrapRadius:r,wrapLink};
  delete value.deform;
  return {value,z};
}

function leaves(items:Item[],result=new Map<string,Block>()){
  for(const c of items)if(c.children)leaves(c.children,result);else result.set(c.id,c);
  return result;
}

/** Called only after the bounded tree walk. Resolve the cloned command
 * payload before saving the feature, including nested unions and cuts.
 * Parsing a saved document only verifies the contact, never mutates it. */
export function wallLinks(items:Item[],previous?:Item[]){
  const blocks=leaves(items),before=previous&&leaves(previous);
  for(const c of blocks.values()){
    const p=c.shape;
    let link=p.wrapLink;
    if(link===undefined)continue;
    if(!link||!p.wrapRadius||p.kind!=='text'||typeof link.host!=='string'||!Number.isFinite(link.azimuth)||
      !Number.isFinite(link.level)||link.level<0||link.level>1||link.size!==undefined&&
      (!Array.isArray(link.size)||link.size.length!==2||!link.size.every(v=>Number.isFinite(v)&&v>=.01&&v<=100000)))
      throw Error('Некорректная привязка надписи');
    const host=blocks.get(link.host),old=before?.get(c.id);
    if(!host){
      if(before?.has(link.host)&&old?.shape.wrapLink?.host===link.host){delete p.wrapLink;continue;}
      throw Error('Не найдена опорная поверхность надписи');
    }
    if(old?.shape.wrapLink?.host===host.id){
      if(p.width!==old.shape.width||p.length!==old.shape.length)link={...link,size:undefined};
      // A separate drag of the label slides it on the wall.
      const prior=before?.get(host.id);
      if(prior&&JSON.stringify(prior)===JSON.stringify(host)&&
        (p.x!==old.shape.x||p.y!==old.shape.y||c.z!==old.z)){
        link={...link,...wallContact(host,[p.x,p.y,c.z])};
      }
    }
    const {value,z}=followWall(p,host,link);
    if(!before){
      if(!p.basis||p.deform||p.angle!==0||Math.abs(c.z-z)>1e-6||
        (['x','y','width','length','wrapRadius'] as const).some(k=>Math.abs(p[k]!-value[k]!)>1e-6)||
        p.basis.flat().some((v,i)=>Math.abs(v-value.basis!.flat()[i])>1e-6))
        throw Error('Положение надписи не соответствует опорной поверхности');
      continue;
    }
    checkPrimitive(value,true);
    if(!Number.isFinite(z)||Math.abs(z)>100000)throw Error('Проверьте высоту надписи');
    c.shape=value;c.z=z;
  }
}

/** All copied nodes already have fresh ids. A copied label never drives or
 * follows the original host. An isolated copy keeps its current curvature. */
export function remapWalls(source:Item[],copies:Item[]){
  const originals=[...leaves(source).keys()],clones=[...leaves(copies).values()];
  const ids=new Map(originals.map((id,i)=>[id,clones[i].id]));
  remapPatternLinks(source,copies,ids);
  for(const c of clones){
    const l=c.shape.wrapLink;
    if(!l)continue;
    const host=ids.get(l.host);
    c.shape={...c.shape,wrapLink:host?{...l,host}:undefined};
  }
  return copies;
}
