import type {CadPartDocument} from './document';
import type {CadSketch,CadSketchEntity} from './sketch';
import {originPlaneFrame,planeFramePoint} from './sketchWorkplane';
import {supportFrame} from './construction';
import {joinSpans,reverse,segment,spatialSpans,type Span} from './patternMetric';
import {apply,checkRoute,identity,minus,pathStep,times,type Basis,type Pattern} from './spatial';

export type RoutePiece={id:string;tool:string;sketchId?:string;flip?:boolean};
export type PatternRoute={pieces:RoutePiece[];reverse:boolean;axes?:Basis;scale?:number};
export type PathEdit={id:string;values:string[]};
export type RouteDoc=Pick<CadPartDocument,'constructions'|'sketches'>&Partial<Pick<CadPartDocument,'stableReferences'>>;
export function routeFrame(sketch:CadSketch,part?:RouteDoc){
  const plane=sketch.support;
  if(sketch.projections?.length)return;
  if(plane==='XY'||plane==='XZ'||plane==='YZ')return originPlaneFrame(plane as 'XY'|'XZ'|'YZ');
  const ref=part?.stableReferences?.find(r=>r.id===plane);
  const item=part?.constructions?.find(o=>o.id===plane);
  if(part&&ref?.semanticRole==='construction-plane'&&item&&!item.link&&!item.sketchId)
    return supportFrame(part,ref);
}
export function planarSpan(sketch:CadSketch,e:CadSketchEntity,part?:RouteDoc):Span{
  const f=routeFrame(sketch,part);
  if(!f)throw Error('Циклическая связь. Нужен независимый эскиз на базовой или вспомогательной плоскости.');
  if(e.type==='line')return segment(planeFramePoint(f,e.data.from),planeFramePoint(f,e.data.to));
  const [x,y]=e.data.center;
  const r=e.type==='arc'?e.data.radius:e.data.diameter/2;
  const start=e.type==='arc'?e.data.startAngle:0;
  const sweep=e.type==='arc'?e.data.endAngle-start:2*Math.PI;
  return {size:r*sweep,at:t=>planeFramePoint(f,[x+r*Math.cos(start+t*sweep),y+r*Math.sin(start+t*sweep)])};
}

export function routeSpans(part:RouteDoc,piece:RoutePiece,cache:Map<string,Span[]>){
  const key=JSON.stringify([piece.sketchId,piece.id,piece.tool]);
  const old=cache.get(key);
  if(old)return piece.flip?reverse(old):old;
  let spans:Span[];
  if(piece.sketchId){
    const s=part.sketches.find(sketch=>sketch.id===piece.sketchId);
    const e=s?.entities.find(entity=>entity.id===piece.id);
    if(!s||!e||e.type!==piece.tool)throw Error('Не найдена кривая эскиза. Отвяжите массив перед удалением.');
    spans=[planarSpan(s,e,part)];
  }else{
    const c=part.constructions?.find(o=>o.id===piece.id);
    if(!c||c.tool!==piece.tool)throw Error('Исходная кривая не найдена. Сначала отвяжите массив.');
    if(c.link||c.sketchId)throw Error('Зависимая кривая не может задавать путь исходных тел.');
    spans=spatialSpans(c.tool,c.values);
  }
  cache.set(key,spans);
  return piece.flip?reverse(spans):spans;
}

export function routeMetric(part:RouteDoc,r:PatternRoute,cache=new Map<string,Span[]>()){
  checkRoute(r);
  const spans=r.pieces.flatMap(piece=>routeSpans(part,piece,cache));
  return joinSpans([r.reverse?reverse(spans):spans]);
}


/** Driven positions are evaluated from the linked source each time.
 * An operation transforms the relative displacements, never the source. */
export function routeOffsets(part:RouteDoc,route:PatternRoute,count:number,spacing?:number,cache?:Map<string,Span[]>){
  if(!Number.isInteger(count)||count<2||count>64)throw Error('Укажите от 2 до 64 экземпляров');
  const path=routeMetric(part,route,cache),scale=route.scale??1;
  const step=pathStep(scale*path.size,path.closed,count,spacing)/scale;
  return Array.from({length:count-1},(_,i)=>times(apply(route.axes??identity,
    minus([...path.at(step*(i+1))],[...path.start])),scale));
}

export function resolveRoute(p:Pattern,part:RouteDoc,edits:PathEdit[]=[]):Pattern{
  if(p.kind!=='positions'||!p.route)return p;
  const d=edits.length?{...part,constructions:part.constructions?.map(c=>{
    const change=edits.find(v=>v.id===c.id);
    return change?{...c,values:change.values}:c;
  })}:part;
  return {...p,offsets:routeOffsets(d,p.route,p.count,p.spacing)};
}
