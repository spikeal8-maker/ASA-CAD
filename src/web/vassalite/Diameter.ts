import {circularWall} from '../../contracts/WallLinks';
import {fitDetails} from '../../contracts/ShapeDetails';
import {dot,orientation,type Basis,type V3} from '../../contracts/spatial';
import type {Block,Item} from '../../contracts/objects';
import {replaceSource} from './spatialItems';

function visit(c:Item,fn:(c:Block)=>void,editable=false){
  if(editable&&c.locked)return;
  if(c.children)c.children.slice(0,editable?c.pattern?.stride:undefined).forEach(v=>visit(v,fn,editable));
  else fn(c);
}

/** A union keeps its construction tree. Offer its actual diameter directly,
 * even if a raised word protrudes beyond the stock's bounding box. */
export function cylinderControl(items:Item[],one:Item|undefined,axes:Basis){
  if(!one)return;
  const hosts=new Set<string>();
  for(const item of items)visit(item,c=>{if(c.shape.wrapLink)hosts.add(c.shape.wrapLink.host);});
  const walls:Block[]=[];
  visit(one,c=>{if(circularWall(c.shape)&&(hosts.has(c.id)||c===one))walls.push(c);},true);
  if(walls.length!==1)return;
  const host=walls[0];
  const linked=hosts.has(host.id);
  const coupled=one===host&&linked&&Math.abs(dot(orientation(host.shape)[2],axes[2]))>1-1e-8;
  return {
    width:host.shape.width,linked,
    resize:(root:Item,value:number)=>replaceSource(root,host.id,c=>c.children?c:{
      ...c,shape:fitDetails({...c.shape,width:value,length:value,independent:undefined})
    }),
    // Keep the circular section for a drag in its own plane.
    dimensions(size:V3,target:V3):V3{
      if(!coupled)return target;
      const d=Math.abs(target[0]-size[0])>=Math.abs(target[1]-size[1])?target[0]:target[1];
      return [d,d,target[2]];
    }
  };
}
