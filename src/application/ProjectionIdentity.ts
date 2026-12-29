import type {CadPartDocument} from '../contracts/document';
import {objectsOf,type Item,type Block} from '../contracts/objects';
import type {CadPoint2} from '../contracts/sketch';
import {planeFramePoint,type CadSketchPlaneFrame as Frame} from '../contracts/sketchWorkplane';
import {dot} from '../contracts/construction/geometry';
import {onSketch} from './SketchSurfaceCurves';
import {arcData,polar,type Edge} from './SketchShapeMath';

// The mesh of a Boolean union keeps its ID even if a member is replaced.
// Check the member tree and relative positions of its members independently of the
// order of faces, triangles or children returned by the renderer.
function members(doc:CadPartDocument,mesh:string,plane?:Frame){
  const roots=objectsOf(doc)??[];
  function find(items:Item[]):Item|undefined{
    for(const item of items){
      if(item.id===mesh)return item;
      const match=item.children&&find(item.children);
      if(match)return match;
    }
  }
  const leaves:Block[]=[];
  function tree(item:Item):unknown{
    const key=[item.id,!!item.hidden];
    if(item.children)return [...key,item.mode,[...item.children].sort(byId).map(tree)];
    leaves.push(item);
    return [...key,item.shape.kind,item.shape.cut];
  }
  const byId=(a:Item,b:Item)=>a.id<b.id?-1:a.id>b.id?1:0;
  const root=find(roots);
  const hierarchy=root?tree(root):[...roots].sort(byId).map(tree);
  // Translation or positive scaling preserves relative positions. A
  // change of which members meet the section can preserve even their order.
  function locations(axis:(b:Block)=>number){
    const values=leaves.map(axis);
    const lo=Math.min(...values),span=Math.max(...values)-lo;
    return values.map(x=>span<1e-8?0:Math.round((x-lo)/span*1e7));
  }
  // A translation through a section plane can replace one island by
  // another without changing the layout or the number of projected edges.
  const heights=plane&&leaves.length>1?leaves.map(({shape,z})=>Math.round(1e6*(
    dot([shape.x,shape.y,z],plane.normal)-dot(plane.origin,plane.normal)))):undefined;
  return JSON.stringify([hierarchy,locations(b=>b.shape.x),locations(b=>b.shape.y),locations(b=>b.z),heights]);
}

export function checkProjectionMembers(before:CadPartDocument,next:CadPartDocument,mesh:string,
  planes?:[Frame,Frame]){
  if(members(before,mesh,planes?.[0])!==members(next,mesh,planes?.[1]))
    throw Error('Состав или расположение тел проекции изменился. Разорвите связь и укажите ребро заново');
}

// A rotation of the sketch axes must not change which corner a dimension
// belongs to, even on a perfectly symmetric profile.
export function reframe(from:Frame,to:Frame){
  const alignment=dot(from.normal,to.normal);
  if(Math.abs(alignment)<1-1e-10)return;
  const move=(point:CadPoint2)=>onSketch(planeFramePoint(from,point),to);
  return (e:Edge):Edge=>{
    if(e.type==='line')return {type:e.type,data:{...e.data,from:move(e.data.from),to:move(e.data.to)}};
    const center=move(e.data.center);
    if(e.type==='circle')return {type:e.type,data:{...e.data,center}};
    const a=move(polar(e.data.center,e.data.radius,e.data.startAngle));
    const b=move(polar(e.data.center,e.data.radius,e.data.endAngle));
    return {type:e.type,data:{...e.data,...arcData(center,alignment>0?a:b,alignment>0?b:a)}};
  };
}
