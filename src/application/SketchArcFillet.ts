import type {CadPoint2 as P,CadSketchEntity as Entity,CadSketchArcData,CadSketchLineData} from '../contracts/document';
import {angleDelta,arcData,containsPoint,curveFromEntity,lineParamOfPoint,pointOnCircle,
  pointOnLine,POINT_EPS as eps,type ArcCurve,type CircleCurve,type LineCurve} from './SketchCurveGeometry';
import {supportIntersections} from './SketchCurveIntersections';
import {buildSketchFillet,type SketchFilletGeometry,type SketchFilletPlannedLine} from './SketchFilletGeometry';

type Parent=LineCurve|ArcCurve;
type Planned=Omit<SketchFilletPlannedLine,'data'>&{data:CadSketchArcData|CadSketchLineData};
export type CurveFillet=Omit<SketchFilletGeometry,'lines'>&{lines:[Planned,Planned];replace?:Entity['id']};
type Result={ok:true;geometry:CurveFillet}|{ok:false;message:string};
const dist=(a:P,b:P)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const angle=(c:P,p:P)=>Math.atan2(p[1]-c[1],p[0]-c[0]);
const end=(c:Parent,start:boolean)=>c.kind==='line'?(start?c.from:c.to):
  pointOnCircle(c.center,c.radius,start?c.start:c.start+c.sweep);
const tangent=(c:Parent,p:P)=>c.kind==='line'?Math.atan2(c.dy,c.dx):angle(c.center,p)+Math.PI/2;

function locus(c:Parent,d:number):LineCurve|CircleCurve{
  if(c.kind==='arc')return {kind:'circle',center:c.center,id:c.id,radius:Math.abs(c.radius+d)};
  const shift=(p:P):P=>[p[0]-c.dy*d/c.len,p[1]+c.dx*d/c.len];
  return {...c,from:shift(c.from),to:shift(c.to)};
}

function trim(curve:Parent,entity:Entity,center:P,offset:number,start:boolean,resize:boolean){
  if(entity.type==='circle')return;
  const p=curve.kind==='line'?pointOnLine(curve,lineParamOfPoint(curve,center)):
    pointOnCircle(curve.center,curve.radius,angle(curve.center,center)+(curve.radius+offset<0?Math.PI:0));
  const far=end(curve,!start);
  if(!resize&&(!containsPoint(curve,p)||dist(p,end(curve,start))<eps)||dist(far,p)<eps)return;
  const common={role:entity.data.role,construction:entity.data.construction};
  let data:Planned['data'];
  if(curve.kind==='line'){
    const t=lineParamOfPoint(curve,p);
    if(start?t>=1:t<=0)return;
    data={...common,from:start?p:far,to:start?far:p};
  }else{
    const a=angle(curve.center,start?p:far),b=angle(curve.center,start?far:p);
    const arc=arcData(curve.center,curve.radius,a,angleDelta(a,b));
    if(!arc||resize&&Math.abs(arc.endAngle-arc.startAngle-curve.sweep)>Math.PI)return;
    data={...common,...arc};
  }
  const plan:Planned={entityId:curve.id,data,endpointUse:start?{a:'drop',b:'keep'}:{a:'keep',b:'drop'}};
  return {plan,p,away:tangent(curve,p)+(start?0:Math.PI)};
}

/** Resolve a previous connector geometrically. Reuse its entity ID, including
 * after reopening or a rigid transformation. Reject ambiguous connectors. */
function bridges(entities:readonly Entity[],a:Parent,b:Parent){
  const found:{startA:boolean;startB:boolean;corner:P;replace?:Entity['id']}[]=[];
  for(const startA of [true,false])for(const startB of [true,false]){
    const p=end(a,startA),q=end(b,startB);
    if(dist(p,q)<eps){found.push({startA,startB,corner:p});continue;}
    for(const entity of entities){
      if(entity.id===a.id||entity.id===b.id||entity.type!=='arc'||entity.data.construction)continue;
      const link=curveFromEntity(entity);
      if(link?.kind!=='arc'||link.sweep>=Math.PI)continue;
      if(Math.abs(Math.sin(tangent(a,p)-tangent(link,p)))>eps||
        Math.abs(Math.sin(tangent(b,q)-tangent(link,q)))>eps)continue;
      if([true,false].some(s=>dist(end(link,s),p)<eps&&dist(end(link,!s),q)<eps))
        found.push({startA,startB,corner:link.center,replace:link.id});
    }
  }
  return found;
}

export function buildCurveFillet(entities:readonly Entity[],first:Entity,second:Entity,radius:number):Result{
  if(first.type==='circle'||second.type==='circle')return {ok:false,message:'Допустимы только два отрезка, отрезок и дуга или две дуги'};
  const a=curveFromEntity(first),b=curveFromEntity(second);
  if(!a||!b||a.kind==='circle'||b.kind==='circle'||a.id===b.id||!Number.isFinite(radius)||radius<=0)
    return buildSketchFillet(first,second,radius);
  const links=bridges(entities,a,b);
  if(a.kind==='line'&&b.kind==='line'&&!links.some(x=>x.replace))return buildSketchFillet(first,second,radius);
  if(links.length!==1)return {ok:false,message:'Укажите кривые с одной общей вершиной или общим скруглением'};
  const {startA,startB,corner,replace}=links[0];
  let geometry:CurveFillet|undefined,score=Infinity;
  for(const da of [-radius,radius])for(const db of [-radius,radius]){
    const la=locus(a,da),lb=locus(b,db);
    if(la.kind==='circle'&&la.radius<eps||lb.kind==='circle'&&lb.radius<eps)continue;
    for(const {point:center} of lb.kind==='line'?supportIntersections(lb,la):supportIntersections(la,lb)){
      const x=trim(a,first,center,da,startA,!!replace),y=trim(b,second,center,db,startB,!!replace);
      if(!x||!y||dist(x.p,y.p)<eps)continue;
      const from=angle(center,x.p),to=angle(center,y.p);
      const forward=angleDelta(from,to)<Math.PI;
      const arc=arcData(center,radius,forward?from:to,forward?angleDelta(from,to):angleDelta(to,from));
      if(!arc||arc.endAngle-arc.startAngle>=Math.PI-eps)continue;
      // Travel into the connector along A and out along B. This eliminates
      // external offset solutions that would cause a cusp at either end.
      const turn=forward?Math.PI/2:-Math.PI/2;
      if(Math.cos(from+turn-x.away)>-.9999999||Math.cos(to+turn-y.away)<.9999999)continue;
      const cost=dist(center,corner)+dist(x.p,end(a,startA))+dist(y.p,end(b,startB));
      if(cost>=score)continue;
      score=cost;
      geometry={lines:[x.plan,y.plan],center,corner,arc,tangentPoints:[x.p,y.p],replace};
    }
  }
  return geometry?{ok:true,geometry}:{ok:false,message:'Нет касательного решения. Уменьшите радиус и проверьте длины кривых.'};
}
