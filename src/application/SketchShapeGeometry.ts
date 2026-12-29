import { validateEntity } from '../contracts/sketch';
import type { CadSketchEntity, CadSketchLineEntity, CadPoint2 as P, CadSketchArcData } from '../contracts/sketch';
import { isProjection, isSketchShape, shapeSteps, type ShapeInput } from '../contracts/sketchShapes';
import { angle, arc, arcData, chain, circle, dist, dot, eps, left, length, line, mid, minus,
  plus, polar, reflect, tau, through, unit, type Edge } from './SketchShapeMath';
import { tangentArc, tangentCircle } from './SketchShapeTangents';
import { sampleShape } from './SketchSampledCurves';

function arcSlot(axis: CadSketchArcData, point: P, size?: number): Edge[] {
  const {center,radius,startAngle:a,endAngle:b}=axis;
  const r = length(size===undefined ? Math.abs(dist(center,point)-radius) : size/2,'Радиус паза');
  const start = polar(center,radius,a), end = polar(center,radius,b);
  if (r >= radius-eps || (b-a>Math.PI && dist(start,end)<=2*r+eps))
    throw new Error('Уменьшите ширину паза, границы пересекаются');
  const outerA = polar(center,radius+r,a), outerB = polar(center,radius+r,b);
  const innerA = polar(center,radius-r,a), innerB = polar(center,radius-r,b);
  return [arc(center,outerA,outerB),arc(end,outerB,innerB),arc(center,innerA,innerB),arc(start,innerA,outerA)];
}

function polygon({mode,sides=6,points:[a,b,p]}:ShapeInput): Edge[] {
  if (!Number.isInteger(sides) || sides<3 || sides>64) throw new Error('Задайте от 3 до 64 сторон');
  const step = tau/sides;
  let center = a, radius = dist(a,b), first = angle(a,b), sign = 1;
  if (mode==='sketch.polygonOutside') {
    radius /= Math.cos(step/2);
    first -= step/2;
  }
  if (mode==='sketch.polygonEdge') {
    const n = left(unit(a,b)), h = dot(minus(p,a),n);
    if (Math.abs(h)<eps) throw new Error('Выберите сторону от ребра');
    sign = Math.sign(h);
    center = plus(mid(a,b),n,sign*radius/(2*Math.tan(step/2)));
    first = angle(center,a);
    radius = dist(a,center);
  }
  return chain(Array.from({length:sides},(_,i)=>polar(center,radius,first+i*step*sign)));
}

export function shapeGeometry(input: ShapeInput, entities: readonly CadSketchEntity[]=[]): Edge[] {
  const {points,mode,lines=[],size} = input;
  if(isProjection(mode)){
    if(input.projectedCurves){
      if(!input.projectedCurves.length||input.projectedCurves.length>512)throw Error('Укажите от 1 до 512 рёбер');
      return input.projectedCurves.map((edge,i)=>{
        const e={type:edge.type,id:'curve_'+i,data:{...edge.data,construction:!!input.construction,role:mode}};
        validateEntity(e,'Проекция');
        if(e.type==='line')length(dist(e.data.from,e.data.to),'Отрезок');
        return {type:e.type,data:e.data} as Edge;
      });
    }
    const paths=input.outlines;
    if(!paths?.length||paths.reduce((sum,c)=>sum+c.length-1,0)>512)
      throw Error('Укажите от 1 до 512 участков проекции');
    return paths.flatMap(path=>{
      if(path.length<2||path.some(p=>p.length!==2||!p.every(Number.isFinite)))throw Error('Проверьте контуры проекции');
      return chain(path,false).map(e=>e.type==='line'
        ?{type:'line' as const,data:{...e.data,construction:!!input.construction,role:mode}}:e);
    });
  }
  const closing=mode==='sketch.polyline'&&points.length===257&&dist(points[0],points[256])<=eps;
  if (!isSketchShape(mode) || (shapeSteps[mode] ? points.length!==shapeSteps[mode] : points.length<2 || points.length>256&&!closing))
    throw new Error('Проверьте число точек построения');
  if (points.some(p=>p.length!==2 || !p.every(Number.isFinite))) throw new Error('Проверьте координаты');
  const [a,b,p,w] = points;
  switch(mode){
    case 'sketch.point':
      // The centre is a snap endpoint. Its construction marks never add material.
      return [[1,0],[0,1],[-1,0],[0,-1]].map(([x,y])=>({
        type:'line',data:{from:a,to:plus(a,[x,y],.75),role:'sketch-point',construction:true},
      }));
    case 'sketch.text': {
      const height=length(size??0,'Высота'),loops=input.outlines;
      if(!loops?.length) throw Error('Введите текст');
      if(loops.reduce((sum,c)=>sum+c.length,0)>512) throw Error('Сократите текст до 512 участков контура');
      return loops.flatMap(loop=>{
        if(loop.length<3||loop.some(p=>p.length!==2||!p.every(Number.isFinite)))throw Error('Проверьте контуры текста');
        return chain(loop.map(q=>plus(a,q,height)));
      });
    }
    case 'sketch.ellipse':
    case 'sketch.spline':
    case 'sketch.controlSpline':
    case 'sketch.conic': return sampleShape(input);
    case 'sketch.midpointLine': return [line(reflect(a,b),b)];
    case 'sketch.polyline': return chain(points,false);
    case 'sketch.rectangleCenter': {
      const [x,y] = reflect(a,b);
      const lo = [Math.min(x,b[0]),Math.min(y,b[1])], hi = [Math.max(x,b[0]),Math.max(y,b[1])];
      return chain([[lo[0],lo[1]],[hi[0],lo[1]],[hi[0],hi[1]],[lo[0],hi[1]]]);
    }
    case 'sketch.rectangle3': {
      const n = left(unit(a,b)), h = dot(minus(p,b),n);
      return chain([a,b,plus(b,n,h),plus(a,n,h)]);
    }
    case 'sketch.circle2': return [circle(mid(a,b),dist(a,b)/2)];
    case 'sketch.circle3': {
      const axis=through(a,b,p);
      return [circle(axis.center,axis.radius)];
    }
    case 'sketch.arcTangent':
    case 'sketch.circleTan2':
    case 'sketch.circleTan3': {
      const count = mode==='sketch.arcTangent' ? 1 : points.length;
      const selected = lines.map(id=>entities.find(e=>e.id===id));
      if (lines.length!==count || new Set(lines).size!==count || selected.some(e=>e?.type!=='line'))
        throw new Error('Выберите разные отрезки эскиза');
      const refs = selected as CadSketchLineEntity[];
      return [count===1 ? tangentArc(refs[0],a,b) : tangentCircle(refs,points,size)];
    }
    case 'sketch.arc3': return [{type:'arc',data:through(a,b,p)}];
    case 'sketch.polygon':
    case 'sketch.polygonOutside':
    case 'sketch.polygonEdge': return polygon(input);
    case 'sketch.slot':
    case 'sketch.slotOverall':
    case 'sketch.slotCenter': {
      const u = unit(a,b), n = left(u);
      const r = length(size===undefined ? Math.abs(dot(n,minus(p,a))) : size/2,'Радиус паза');
      if (mode==='sketch.slotOverall' && dist(a,b)<=2*r+eps) throw new Error('Длина паза должна быть больше его ширины');
      const start = mode==='sketch.slotOverall'?plus(a,u,r):mode==='sketch.slotCenter'?reflect(a,b):a;
      const end = mode==='sketch.slotOverall'?plus(b,u,-r):b;
      const x = plus(start,n,-r), y = plus(end,n,-r), z = plus(end,n,r), t = plus(start,n,r);
      return [line(x,y),arc(end,y,z),line(z,t),arc(start,t,x)];
    }
    case 'sketch.arcSlot3': return arcSlot(through(a,b,p),w,size);
    case 'sketch.arcSlotCenter': return arcSlot(arcData(a,b,p),w,size);
  }
}
