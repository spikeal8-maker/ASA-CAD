import type { CadPlaneName } from '../contracts/commands';
import { createEmptyCadDocument } from '../contracts/document';
import { polar, type Point } from '../contracts/drafting';
import { tau, turn } from '../contracts/curveBase';
import type { CadSketchEntity } from '../contracts/sketch';
import { addPocket, type DrawingCuts } from './DrawingCuts';
import { applyFeature } from './commands/PartFeatures';
import { buildSketchProfile, buildPrismProfiles } from './SketchProfile';
import { profileSketch, type DrawingLoop } from './DrawingContours';

export type SolidOptions={
  title:string; distance:number; direction:'forward'|'reverse'|'symmetric'; plane:CadPlaneName; centered:boolean;
};

/** Include quadrant extrema rather than fitting to the display tessellation of an arc. */
export function loopBox(loop:DrawingLoop){
  const vertices=[...loop.loop.outline];
  for(const e of loop.entities){
    if(e.type!=='arc')continue;
    const {center,radius,startAngle,endAngle}=e.data;
    for(let i=0;i<4;i++){
      const t=i*tau/4;
      if(turn(startAngle,t)<endAngle-startAngle)vertices.push(polar(center,radius,t));
    }
  }
  let x=Infinity,y=Infinity,r=-Infinity,t=-Infinity;
  for(const [a,b] of vertices){x=Math.min(x,a);y=Math.min(y,b);r=Math.max(r,a);t=Math.max(t,b);}
  return {x,y,width:r-x,height:t-y};
}

function shifted(e:CadSketchEntity,dx:number,dy:number):CadSketchEntity{
  const move=([x,y]:Point):Point=>[x-dx,y-dy];
  switch(e.type){
    case 'line':return {...e,data:{from:move(e.data.from),to:move(e.data.to)}};
    case 'circle':return {...e,data:{...e.data,center:move(e.data.center)}};
    case 'arc':return {...e,data:{...e.data,center:move(e.data.center)}};
  }
}

/** An independent native part. No drawing IDs, renderer data or runtime objects persist. */
export function drawingSolid(outer:DrawingLoop,holes:DrawingLoop[],options:SolidOptions,cuts?:DrawingCuts,regions?:DrawingLoop[]){
  const {title,distance,direction,plane,centered}=options;
  if(!title.trim()||title.length>120)throw Error('Введите название детали до 120 символов.');
  if(!Number.isFinite(distance)||distance<=0)throw Error('Задайте положительное расстояние в миллиметрах.');
  if(holes.some(h=>h.loop.area>=outer.loop.area))throw Error('Проверьте выбор внешнего контура.');
  const boxes=(regions??[outer]).map(loopBox);
  const cx=(Math.min(...boxes.map(b=>b.x))+Math.max(...boxes.map(b=>b.x+b.width)))/2;
  const cy=(Math.min(...boxes.map(b=>b.y))+Math.max(...boxes.map(b=>b.y+b.height)))/2;
  const place=(c:DrawingLoop)=>c.entities.map(e=>shifted(e,centered?cx:0,centered?cy:0));
  const pockets=holes.filter(h=>cuts?.has(h));
  if(pockets.length)buildSketchProfile(profileSketch([outer,...holes].flatMap(place)));
  const sketch=profileSketch((regions??[outer,...holes.filter(h=>!cuts?.has(h))]).flatMap(place));
  sketch.support=plane;
  if(regions)buildPrismProfiles(sketch);
  else buildSketchProfile(sketch);
  const part=createEmptyCadDocument('part',{title:title.trim()});
  part.sketches.push(sketch);
  applyFeature(part,{id:'feature.extrude',payload:{
    sketchId:sketch.id,distance,reverse:direction==='reverse',symmetric:direction==='symmetric'
  }});
  for(const h of pockets)addPocket(part,plane,place(h),cuts!.get(h)!);
  return part;
}
