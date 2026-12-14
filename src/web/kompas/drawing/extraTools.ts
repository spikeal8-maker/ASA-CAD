import {angle,canHatch,distance,polar,validateGeometry,type DraftGeometry as G,type DraftEntity as Entity,type Point,type Stroke} from '../../../contracts/drafting';
import {crossings} from './curveIntersections';
import {deformation} from './curveVariants';
import {delta,isLinear,translated,vertices} from './geometry';
import {align,bounds,chain,cut,restore,sameLayer,undoCorner} from './curveRepair';
import {shapes} from './curveShapes';
import {at,eps} from './curveMath';
import {defaultOptions,transform} from './operations';

export const steps={
  ellipseTangent:["#Первая прямая","#Вторая прямая","Центр осевого эллипса"],
  roundAll:["#Укажите прямоугольник. Радиус задаётся в параметрах"],
  bevelAll:["#Укажите прямоугольник. Катет задаётся в параметрах"],
  pointGap:["Начальная точка","Укажите направление. Расстояние задаётся в параметрах"],
  allCross:["#Выберите отрезок или окружность"],
  guideOuter:["#Укажите окружность","Внешняя точка","Укажите сторону касания"],
  guideCommon:["#Первая окружность","#Вторая окружность","Укажите сторону касания"],
  centerAngleRect:["Центр","Середина стороны","Укажите ширину"],
  arcSweep:["Начало дуги","Конец дуги. Угол задаётся в параметрах"],
  ellipseBox:["Первый угол рамки","Второй угол рамки"],
  ellipseTilt:["Центр","Первая полуось","Укажите вторую полуось"],
  ellipsePara:["Первая вершина","Вторая вершина","Третья вершина"],
  ellipseCenterPara:["Центр","Середина стороны","Вершина параллелограмма"],
  ellipseFit:["Центр","Первая точка","Вторая точка","Третья точка"],
  ellipseArc:["Центр","Первая полуось","Укажите вторую полуось","Конец дуги против часовой стрелки"],
  splinePoles:["Начало","Первый полюс","Второй полюс","Третий полюс","Конец"],
  rotateBox:["Первый угол рамки","Второй угол рамки","Центр поворота","Начальный луч","Конечный луч"],
  scaleBox:["Первый угол рамки","Второй угол рамки","Центр масштаба","Исходная длина","Новая длина"],
  slot:["Центр первого торца","Центр второго торца","Укажите край паза по ширине"],
  arcSlot:["Центр дуги","Начало оси паза","Конец оси против часовой стрелки","Укажите внешний край паза"],
  multiLine:["Начало оси","Конец оси","Укажите край полосы"],
  bezier:["Начало","Первая управляющая точка","Вторая управляющая точка","Конец"],
  splinePoints:["Начало","Вторая точка","Третья точка","Конец"],
  conic:["Начало","Пересечение касательных","Конец"],
  arcEnds:["Первый конец диаметра","Второй конец диаметра"],
  arcTangent:["#Укажите отрезок у конца сопряжения","Конечная точка дуги"],
  circleOn:["#Положение центра на линии или окружности","Точка окружности"],
  touchCircle:["#Выберите прямую или окружность","Центр новой окружности"],
  touchTwo:["#Первая прямая или окружность","#Вторая прямая или окружность","Укажите решение. Радиус задаётся в параметрах"],
  touchThree:["#Первая прямая или окружность","#Вторая прямая или окружность","#Третья прямая или окружность","Укажите ближайший центр"],
  tangentAt:["#Точка касания на окружности","Длина и направление"],
  commonTangent:["#Первая окружность","#Вторая окружность","Укажите сторону касания"],
  onCurve:["#Точка отрезка, дуги или окружности"],
  crossPoint:["#Первая прямая или окружность","#Вторая прямая или окружность","Укажите ближайшее пересечение"],
  dividePoints:["#Выберите отрезок, дугу или окружность"],
  guideParallel:["#Выберите отрезок","Точка прямой"],
  guideNormal:["#Выберите отрезок","Точка прямой"],
  guideTouch:["#Точка на окружности"],
  joinChain:["#Укажите звено цепочки отрезков"],
  likeObject:["#Выберите образец","Точка привязки копии"],
  moveBy:["#Выберите объект","Базовая точка","Новое положение"],
  copyPath:["#Выберите образец","#Выберите направляющую отрезок, дугу или окружность"],
  copyRings:["#Выберите образец","Общий центр","Точка второго кольца"],
  trimSpan:["#Первый предел на отрезке или дуге","Второй предел"],
  restoreSpan:["#Первая часть отрезка или дуги","#Вторая часть"],
  alignEdge:["#Выберите прямую границу","#Выберите отрезок у изменяемого конца"],
  removeCorner:["#Выберите фаску или дугу между сторонами"],
  clearBox:["Первый угол рамки","Второй угол. Удалятся целиком попавшие внутрь примитивы"],
  stretchBox:["Первый угол рамки","Второй угол рамки","Базовая точка","Новое положение"],
  removeGuides:["#Укажите одну из вспомогательных прямых текущего слоя"],
  toSpline:["#Укажите ломаную из четырёх вершин"],
  fillShape:["#Выберите замкнутый контур"],
};
export type ExtraMode=keyof typeof steps;
export const isExtra=(key:string):key is ExtraMode=>Object.hasOwn(steps,key);
export function accept(mode:ExtraMode,index:number,g:Entity){
  if(mode==='ellipseTangent')return isLinear(g);
  if(mode==='roundAll'||mode==='bevelAll')return g.type==='rectangle'&&!g.hatch&&!g.solid;
  if(mode==='fillShape')return canHatch(g);
  if(mode==='toSpline')return g.type==='polyline'&&g.points.length===4&&!g.hatch&&!g.solid;
  if(mode==='removeGuides')return isLinear(g)&&g.style==='auxiliary';
  if(['guideTouch','guideOuter','guideCommon','commonTangent','tangentAt'].includes(mode))return g.type==='circle';
  if(['guideNormal','guideParallel','alignEdge','joinChain','arcTangent'].includes(mode))return isLinear(g);
  if(['trimSpan','restoreSpan','removeCorner'].includes(mode))return (isLinear(g)||g.type==='arc')&&g.style!=='auxiliary';
  if(['likeObject','moveBy','copyRings'].includes(mode)||mode==='copyPath'&&index===0)return !g.source&&!g.links?.some(Boolean);
  return isLinear(g)||g.type==='circle'||g.type==='arc'&&['circleOn','allCross','dividePoints','onCurve','copyPath'].includes(mode);
}
export type Result={add:G[];remove?:Entity['id'][];update?:Entity['id']};
export function compute(mode:ExtraMode,p:Point[],refs:Entity[],list:Entity[],gap:number,count:number,style:Stroke,layer?:string,sweep=90):Result{
  const [a,b,c]=p,[e,f]=refs;
  if(['copyPath','copyRings','dividePoints'].includes(mode)&&(!Number.isInteger(count)||count<2||count>100))
    throw Error('Укажите от 2 до 100 позиций');
  switch(mode){
    case 'roundAll':case 'bevelAll':{
      const v=vertices(e).slice(0,4);
      if(!(gap>0)||v.some((x,i)=>distance(x,v[(i+1)%4])<=gap*2))throw Error('Размер должен быть меньше половины меньшей стороны');
      const edges:G[]=[];
      const ccw=(v[2][0]-v[0][0])*(v[2][1]-v[0][1])>0;
      v.forEach((o,i)=>{
        const a=v[(i+3)%4],b=v[(i+1)%4];
        const x=polar(o,gap,angle(o,a)),y=polar(o,gap,angle(o,b));
        const center:Point=[x[0]+y[0]-o[0],x[1]+y[1]-o[1]];
        edges.push({type:mode==='roundAll'?'arc':'line',style:e.style,layer:e.layer,
          points:mode==='bevelAll'?[x,y]:ccw?[center,x,y]:[center,y,x]});
        edges.push({type:'line',style:e.style,layer:e.layer,points:[y,polar(b,gap,angle(b,o))]});
      });
      return {add:edges,remove:[e.id]};
    }
    case 'allCross':{
      const hits=crossings(e,list);
      if(!hits.length)throw Error('Нет пересечений');
      return {add:hits.map(p=>({type:'point',points:[p],style,layer}))};
    }
    case 'joinChain':return chain(e,list);
    case 'fillShape':return {add:[{...e,solid:!e.solid,hatch:false}],update:e.id};
    case 'toSpline':return {add:shapes('splinePoints',e.points,[],gap,count).map(g=>({...g,layer:e.layer,style:e.style})),update:e.id};
    case 'likeObject':return {add:[translated(e,delta(e.points[0],b))]};
    case 'moveBy':return {add:[translated(e,delta(b,c))],update:e.id};
    case 'copyPath':{
      const n=f.type==='circle'?count:count-1;
      const add=Array.from({length:count},(_,i)=>at(f,i/n)).filter(o=>distance(o,e.points[0])>eps)
        .map(q=>translated(e,delta(e.points[0],q)));
      return {add};
    }
    case 'copyRings':{
      const r=distance(b,e.points[0]),s=distance(b,c);
      if(r<eps||s<eps||Math.abs(r-s)<eps)throw Error('Нужны два разных ненулевых радиуса');
      const other=translated(e,delta(e.points[0],polar(b,s,angle(b,e.points[0]))));
      const ring=(g:G)=>transform({...e,...g},'polarArray',{...defaultOptions,count,ox:b[0],oy:b[1]});
      return {add:[...ring(e),other,...ring(other)]};
    }
    case 'removeCorner':return undoCorner(e,list);
    case 'trimSpan':return {add:cut(e,a,b),remove:[e.id]};
    case 'restoreSpan':return {add:[restore(e,f)],remove:[e.id,f.id]};
    case 'alignEdge':return {add:[align(e,f,b)],update:f.id};
    case 'removeGuides':return {add:[],remove:list.filter(g=>g.style==='auxiliary'&&isLinear(g)&&sameLayer(g,e)).map(g=>g.id)};
    case 'clearBox':case 'stretchBox':case 'scaleBox':case 'rotateBox':{
      const map=mode==='clearBox'?null:deformation(mode,p);
      const inside=([x,y]:Point)=>(x-a[0])*(x-b[0])<=0&&(y-a[1])*(y-b[1])<=0;
      const remove:Entity['id'][]=[];
      const additions:G[]=[];
      for(const g of list){
        if(g.style==='auxiliary')continue;
        const v=bounds(g);
        if(!v.length)continue;
        if(mode==='clearBox'){
          if(v.every(inside))remove.push(g.id);
        }else if(v.every(inside)){
          const points=g.points.map(map!);
          if(mode==='rotateBox'&&g.type==='ellipse')throw Error('Поворот осевого эллипса не поддерживается');
          additions.push(mode==='rotateBox'&&g.type==='rectangle'?{...g,type:'polyline',points:vertices(g).map(map!)}:{...g,points});
          remove.push(g.id);
        }else if(v.some(inside)&&(isLinear(g)||g.type==='rectangle'||g.type==='polyline'||g.type==='polygon')){
          const points=vertices(g).map(q=>inside(q)?map!(q):q);
          additions.push(isLinear(g)?{...g,points}:{type:'polyline',layer:g.layer,style:g.style,hatch:g.hatch,solid:g.solid,points});
          remove.push(g.id);
        }
      }
      if(!remove.length)throw Error('В рамке нет подходящих объектов');
      return {add:additions,remove};
    }
    default:{
      if(mode==='touchTwo'&&!(gap>0))throw Error('Задайте положительный радиус');
      const add=shapes(mode,p,refs,gap,count,sweep).map(g=>({...g,style:mode.startsWith('guide')?'auxiliary' as const:style,layer}));
      add.forEach(g=>validateGeometry(g));
      return {add};
    }
  }
}
