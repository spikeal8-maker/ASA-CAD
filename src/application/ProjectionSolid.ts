import type { CadPartDocument } from '../contracts/document';
import { createCadId, type CadSketchEntityId } from '../contracts/ids';
import { createEmptyCadDocument } from '../contracts/document';
import type { CadSketchEntity } from '../contracts/sketch';
import type { Point } from '../contracts/drafting';
import { tau, turn } from '../contracts/curveBase';
import { applyFeature } from './commands/PartFeatures';
import { buildSketchProfile, profileLoopRelation } from './SketchProfile';
import { profileSketch, type DrawingLoop } from './DrawingContours';
import { addPocket, type DrawingCuts } from './DrawingCuts';
import { checkSilhouettes } from './ProjectionCheck';
import { loopBox } from './DrawingSolid';

export type FaceView='top'|'front'|'left';
export type ViewProfile={outer:DrawingLoop;holes:DrawingLoop[]};
export type ProjectionSet=Partial<Record<FaceView,ViewProfile>>;
export const viewNames={top:'Сверху',front:'Спереди',left:'Слева'};
export const planes={top:'XY',front:'XZ',left:'YZ'} as const;

export function viewDimensions(views:ProjectionSet){
  const paths=Object.values(views).map(v=>v.outer);
  if(paths.length<2)throw Error('Укажите контуры хотя бы двух видов.');
  for(let i=0;i<paths.length;i++)for(const other of paths.slice(i+1)){
    if(profileLoopRelation(paths[i].loop,other.loop)!=='outside'||profileLoopRelation(other.loop,paths[i].loop)!=='outside')
      throw Error('Выберите отдельные внешние контуры видов без наложений.');
  }
  const plan=views.top&&loopBox(views.top.outer),front=views.front&&loopBox(views.front.outer),side=views.left&&loopBox(views.left.outer);
  function common(label:string,a?:number,b?:number){
    if(a!==undefined&&b!==undefined&&Math.abs(a-b)>1e-5)
      throw Error(label+' не совпадает. На видах '+Number(a.toFixed(5))+' и '+Number(b.toFixed(5))+' мм.');
    return (a??b)!;
  }
  return {
    x:common('Ширина X сверху и спереди',plan?.width,front?.width),
    y:common('Глубина Y сверху и слева',plan?.height,side?.width),
    z:common('Высота Z спереди и слева',front?.height,side?.height)
  };
}

function rectangle(width:number,height:number){
  const x=width/2,y=height/2, corners:Point[]=[[-x,-y],[x,-y],[x,y],[-x,y]];
  return corners.map((from,i):CadSketchEntity=>({id:createCadId<CadSketchEntityId>('entity'),type:'line',
    data:{from,to:corners[(i+1)%4]}}));
}

/** The drawing projection uses (-Y,Z) for the left view. Mirror X and reverse
 * arc traversal to preserve the same analytic sweep in the YZ sketch. */
function placed(edge:CadSketchEntity,box:ReturnType<typeof loopBox>,mirror:boolean):CadSketchEntity{
  const move=([u,v]:Point):Point=>[(u-box.x-box.width/2)*(mirror?-1:1),v-box.y-box.height/2];
  const id=edge.id;
  if(edge.type==='line')return {id,type:'line',data:{from:move(edge.data.from),to:move(edge.data.to)}};
  const center=move(edge.data.center);
  if(edge.type==='circle')return {id,type:'circle',data:{center,diameter:edge.data.diameter}};
  const {startAngle:a,endAngle:b,radius}=edge.data;
  const startAngle=mirror?turn(0,Math.PI-b+tau):a;
  return {id,type:'arc',data:{center,radius,startAngle,endAngle:startAngle+(b-a)}};
}

function operation(part:CadPartDocument,face:FaceView,edges:CadSketchEntity[],height?:number){
  const sketch=profileSketch(edges);
  sketch.support=planes[face];
  sketch.name='Эскиз '+(part.sketches.length+1)+' · '+viewNames[face];
  buildSketchProfile(sketch);
  part.sketches.push(sketch);
  const sketchId=sketch.id;
  if(height)applyFeature(part,{id:'feature.extrude',payload:{sketchId,distance:height,symmetric:true}});
  else applyFeature(part,{id:'feature.cutExtrude',payload:{sketchId,end:'through-all'}});
}

/** Intersect the orthogonal extrusions using the existing native through-cut.
 * Subtract a surrounding frame minus its opening, then each transverse bore.
 * This keeps every operation editable and compatible with the v4 runtime. */
export function projectionSolid(title:string,views:ProjectionSet,cuts?:DrawingCuts){
  if(!title.trim()||title.length>120)throw Error('Введите название детали до 120 символов.');
  const {x,y,z}=viewDimensions(views);
  checkSilhouettes(views);
  const part=createEmptyCadDocument('part',{title:title.trim()});
  const top=views.top;
  if(top){
    const box=loopBox(top.outer);
    const mapped=(c:DrawingLoop)=>c.entities.map(e=>placed(e,box,false));
    if(top.holes.some(h=>cuts?.has(h)))buildSketchProfile(profileSketch([top.outer,...top.holes].flatMap(mapped)));
    operation(part,'top',[top.outer,...top.holes.filter(h=>!cuts?.has(h))].flatMap(mapped),z);
  }else operation(part,'top',rectangle(x,y),z);
  for(const name of ['front','left'] as const){
    const view=views[name];
    if(!view)continue;
    const box=loopBox(view.outer);
    const map=(c:DrawingLoop)=>c.entities.map(e=>placed(e,box,name==='left'));
    // A series of independent OCC cuts can silently merge intersecting bores,
    // or absorb one bore inside another. Validate the whole view first.
    if(view.holes.length){
      if(view.holes.some(h=>h.loop.area>=view.outer.loop.area))throw Error('Проверьте выбор внешнего контура.');
      buildSketchProfile(profileSketch([view.outer,...view.holes].flatMap(map)));
    }
    const margin=Math.max(1,box.width,box.height)*.1;
    // A plain bounding rectangle adds no material restriction.
    if(view.outer.entities.length!==4||!view.outer.entities.every(e=>e.type==='line'&&
      (e.data.from[0]===e.data.to[0]||e.data.from[1]===e.data.to[1]))){
      operation(part,name,[...rectangle(box.width+margin,box.height+margin),...map(view.outer)]);
    }
    for(const hole of view.holes)if(!cuts?.has(hole))operation(part,name,map(hole));
  }
  // All shoulders and through cuts must exist before measuring a blind depth.
  for(const name of ['top','front','left'] as const){
    const view=views[name];
    if(!view||!cuts?.size)continue;
    const box=loopBox(view.outer);
    for(const hole of view.holes){
      const cut=cuts.get(hole);
      if(cut)addPocket(part,planes[name],hole.entities.map(e=>placed(e,box,name==='left')),cut);
    }
  }
  return part;
}
