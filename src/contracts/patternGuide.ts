import type {Block,Item} from './objects';
import {hasDetails} from './ShapeDetails';
import type {BodySource} from './importedBody';
import type {CircularEdge} from './render';
import {arcOffsets,importArc,type ImportedArc} from './importedArc';
import {apply,cross,identity,minus,orientation,pathStep,project,times,type Basis,type PositionedPattern,type V3} from './spatial';

/** Only the local span and traversal direction matter for a translated array.
 * No segment index or transient mesh id survives the pick. */
export type PatternGuide={body:string;direction:1|-1} & (
  {kind:'box';axis:0|1|2}|{kind:'rim';inner:boolean;phase:number}|
  {kind:'import';revision:string;points:V3[];arc?:ImportedArc}
);

/** Rigid/affine edits of an imported body preserve its local edge. Replacing
 * the file or re-triangulating does not. Track the geometry alone, never
 * viewer segment numbers, face colours, names or generated mesh IDs. */
function revision(s:BodySource){
  const text=s.format==='step'?s.text:JSON.stringify([s.vertices,s.indices]);
  let a=2166136261,b=1;
  for(let i=0;i<text.length;i++){
    const n=text.charCodeAt(i);
    a=Math.imul(a^n,16777619);
    b=Math.imul(b,31)+n|0;
  }
  return [s.format,text.length,a,b].join('.');
}
const normalized=(p:unknown):p is V3=>Array.isArray(p)&&p.length===3&&
  p.every((v,i)=>Number.isFinite(v)&&Math.abs(v-(i===2?.5:0))<.51);

function plain(item?:Item):item is Block{
  return !!item?.shape&&!item.shape.deform&&!item.shape.cut&&!hasDetails(item.shape);
}
const circular=(b:Block)=>(b.shape.kind==='cylinder'||b.shape.kind==='tube')&&
  (!b.shape.independent||Math.abs(b.shape.width-b.shape.length)<1e-6);

export function transformLayout(p:PositionedPattern,vector:(v:V3)=>V3,scale=1):PositionedPattern{
  const next={...p,offsets:p.offsets.map(vector)};
  if(p.spacing)next.spacing=p.spacing*scale;
  if(p.route){
    const axes=(p.route.axes??identity).map(axis=>times(vector(axis),1/scale)) as Basis;
    next.route={...p.route,axes,scale:(p.route.scale??1)*scale};
  }
  return next;
}

/** Reflectors restore right-handedness by reversing the local X basis. */
export function reflectedLayout(p:PositionedPattern,vector:(v:V3)=>V3,scale=1):PositionedPattern{
  const g=p.guide;
  const next=transformLayout(p,vector,scale);
  if(g?.kind==='rim')next.guide={...g,phase:Math.PI-g.phase,direction:g.direction===1?-1:1};
  if(g?.kind==='box'&&g.axis===0)next.guide={...g,direction:g.direction===1?-1:1};
  return next;
}

export function guideOf(item:Item|undefined,points:V3[],circle?:CircularEdge):PatternGuide|undefined{
  if(!plain(item)||points.length<2)return;
  const p=item.shape,basis=orientation(p);
  const local=points.map(v=>project(basis,minus(v,[p.x,p.y,item.z])));
  const near=(a:number,b:number)=>Math.abs(a-b)<1e-4;
  if(p.kind==='imported'&&p.source&&local.length<=2049){
    const scale=([x,y,z]:V3):V3=>[x/(p.flip?-p.width:p.width),y/p.length,z/p.height];
    const route=local.map(scale);
    if(route.every(normalized)){
      const arc=circle&&p.source.format==='step'?importArc(circle,points,v=>scale(project(basis,v))):undefined;
      return {body:item.id,direction:1,kind:'import',revision:revision(p.source),points:route,...arc&&{arc}};
    }
  }
  if(p.kind==='box'&&points.length===2){
    const edges=[p.width,p.length,p.height];
    if(!local.every(v=>v.every((n,i)=>near(Math.abs(i===2?n-p.height/2:n),edges[i]/2))))return;
    const delta=minus(local[1],local[0]);
    for(const axis of [0,1,2] as const)if(near(Math.abs(delta[axis]),edges[axis])&&
      delta.every((n,i)=>i===axis||near(n,0)))return {body:item.id,direction:delta[axis]>0?1:-1,kind:'box',axis};
  }
  if(!circular(item)||points.length<5||!near(Math.hypot(...minus(local[0],local.at(-1)!)),0))return;
  const z=local[0][2],r=p.width/2;
  if(!near(z,0)&&!near(z,p.height))return;
  const inner=p.kind==='tube'&&near(Math.hypot(local[0][0],local[0][1]),r-p.wall);
  if(!local.every(([x,y,h])=>near(z,h)&&near(Math.hypot(x,y),inner?r-p.wall:r)))return;
  const phase=Math.atan2(local[0][1],local[0][0]);
  return {body:item.id,kind:'rim',inner,phase,direction:cross(local[0],local[1])[2]>0?1:-1};
}

export function guideOffsets(g:PatternGuide,item:Item|undefined,count:number,spacing?:number):V3[]{
  if(!plain(item)||item.id!==g.body||![1,-1].includes(g.direction))
    throw Error('Сначала отвяжите траекторию массива от исходного ребра.');
  const p=item.shape,basis=orientation(p);
  if(g.kind==='import'){
    if(p.kind!=='imported'||!p.source||!Array.isArray(g.points)||g.points.length<2||g.points.length>2049||
      !g.points.every(normalized)||revision(p.source)!==g.revision)
      throw Error('Исходное ребро изменилось. Отвяжите путь и выберите ребро заново.');
    const world=([x,y,z]:V3)=>apply(basis,[x*(p.flip?-p.width:p.width),y*p.length,z*p.height]);
    if(g.arc!==undefined)return arcOffsets(g.arc,world,g.direction===-1,count,spacing);
    const path=g.direction===1?g.points:[...g.points].reverse();
    return path.slice(1).map(point=>world(minus(point,path[0])));
  }
  if(g.kind==='box'&&p.kind==='box'&&[0,1,2].includes(g.axis)){
    return [times(basis[g.axis],g.direction*[p.width,p.length,p.height][g.axis])];
  }
  if(g.kind==='rim'&&circular(item)&&Number.isFinite(g.phase)&&typeof g.inner==='boolean'&&(!g.inner||p.kind==='tube')){
    const radius=p.width/2-(g.inner?p.wall:0);
    const at=(a:number):V3=>[radius*Math.cos(a),radius*Math.sin(a),0];
    const start=at(g.phase);
    if(spacing!==undefined){
      pathStep(2*Math.PI*radius,true,count,spacing);
      return Array.from({length:count-1},(_,i)=>apply(basis,minus(at(g.phase+g.direction*spacing*(i+1)/radius),start)));
    }
    return Array.from({length:count},(_,i):V3=>i===count-1?[0,0,0]:
      apply(basis,minus(at(g.phase+g.direction*2*Math.PI*(i+1)/count),start)));
  }
  throw Error('Форма направляющего ребра изменилась. Сначала отвяжите траекторию массива.');
}

/** Rebind a copied pair to its own drivers. An isolated copy keeps the
 * resolved layout without introducing a reference to the original body. */
export function remapPatternLinks(source:Item[],copies:Item[],leaves:Map<string,string>){
  const roots=new Map(source.map((v,i)=>[v.id,copies[i].id]));
  for(const [i,copy] of copies.entries()){
    const old=source[i].children&&source[i].pattern;
    if(!copy.children||!copy.pattern||!old)continue;
    const p={...copy.pattern};
    if(old.templateId){
      const owner=roots.get(old.templateId);
      if(owner)p.templateId=owner;
      else delete p.templateId;
    }
    if(p.kind==='positions'&&p.guide&&old.kind==='positions'&&old.guide){
      const body=leaves.get(old.guide.body);
      if(body)p.guide={...p.guide,body};
      else{
        if(p.guide.kind==='import'&&p.guide.arc||p.guide.kind==='rim'&&p.spacing){p.layout='points';delete p.spacing;}
        delete p.guide;
      }
    }
    copy.pattern=p;
  }
}
