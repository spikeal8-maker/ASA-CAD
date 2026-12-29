import {add,along,axis,circle,cross,dir,dot,dots,edge,intersection,intersectPlane,length,mix,num,
  path,planar,plane,pt,rotate,scale,sub,unit,type Tools,type V} from './geometry';

const a=pt('Точка 1'),b=pt('Точка 2','36 0 0'),c=pt('Точка 3','0 25 0');
const first=plane('Плоскость 1'),second=plane('Плоскость 2','0 0 0; 0 1 0');
const base=edge('Ребро 1'),parallel=edge('Ребро 2','0 15 0; 40 15 0');
const position=num('Положение, %',50);
function byEdges([p,u]:[V,V],[q,v]:[V,V]){
  const n=cross(u,v);
  if(length(n)<1e-8)return planar(p,cross(u,sub(q,p)));
  if(Math.abs(dot(unit(n),sub(q,p)))>1e-6)throw Error('Скрещивающиеся рёбра не лежат в одной плоскости');
  return planar(p,n);
}
function throughCurve(line:V[]){
  const [p,q]=line;
  const n=unit(cross(sub(q,p),sub(line[2],p)));
  if(line.some(r=>Math.abs(dot(n,sub(r,p)))>1e-6))throw Error('Кривая не лежит в плоскости');
  return planar(p,n);
}
export const datums:Tools={
  jointOrigin:{title:'Начало соединения',native:'JointOrigin',fields:[pt('Точка соединения')],build:f=>{
    const origin=f.v(0);
    const ends:V[]=[add(origin,[8,0,0]),add(origin,[0,8,0]),add(origin,[0,0,8])];
    return {points:[origin],paths:[],tips:ends.map(end=>[origin,end]),labels:ends.map((end,i)=>[end,'XYZ'[i]])};
  }},
  plane:{title:'Смещенная плоскость',native:'ConstructionPlaneOffsetFromPlaneCommand',fields:[plane(),num('Смещение, мм',10)],build:f=>{
    const [p,n]=f.plane(0);return planar(add(p,scale(n,f.n(1))),n);
  }},
  three:{title:'Плоскость через три точки',native:'ConstructionPlaneFromThreePointsCommand',fields:[a,b,c],
    build:f=>planar(f.v(0),cross(sub(f.v(1),f.v(0)),sub(f.v(2),f.v(0))))},
  linePoint:{title:'Плоскость через ребро и точку',fields:[edge(),pt('Точка','0 12 0')],build:f=>{
    const [p,d]=f.line(0);return planar(p,cross(d,sub(f.v(1),p)));
  }},
  curve:{title:'Плоскость через плоскую кривую',fields:[path()],build:f=>throughCurve(f.list(0,3))},
  angle:{title:'Плоскость под углом',native:'ConstructionPlaneAtAngleCommand',
    fields:[edge('Ось поворота'),plane('Начальная плоскость'),num('Угол, °',45)],build:f=>{
      const [p,v]=f.line(0),[q,n]=f.plane(1);
      if(Math.abs(dot(n,v))>1e-6||Math.abs(dot(n,sub(q,p)))>1e-6)throw Error('Ось должна лежать в начальной плоскости');
      return planar(p,rotate(n,v,f.rad(2)));
    }},
  mid:{title:'Средняя плоскость',native:'ConstructionMidPlaneCommand',fields:[first,plane('Плоскость 2','0 0 20; 0 0 1')],build:f=>{
    const [p,u]=f.plane(0),[q,v]=f.plane(1);
    if(length(cross(u,v))<1e-8)return planar(mix(p,q,.5),u);
    return planar(intersection([p,u],[q,v])[0],add(u,v));
  }},
  parallel:{title:'Плоскость через точку параллельно другой плоскости',fields:[pt('Точка','0 0 15'),plane()],build:f=>planar(f.v(0),f.plane(1)[1])},
  normal:{title:'Плоскость через точку перпендикулярно ребру',fields:[edge(),pt('Точка','20 0 10')],build:f=>planar(f.v(1),f.line(0)[1])},
  perpendicular:{title:'Плоскость через ребро параллельно/перпендикулярно грани',native:'ConstructionPlanePerpendicularToPlaneCommand',
    fields:[edge(),plane('Грань'),num('Перпендикулярно (1) или параллельно (0)',1)],build:f=>{
      const [p,v]=f.line(0),n=f.plane(1)[1];
      if(f.n(2)===1)return planar(p,cross(v,n));
      if(f.n(2)!==0||Math.abs(dot(n,v))>1e-7)throw Error('Проверьте режим и направление ребра');
      return planar(p,n);
    }},
  twoEdges:{title:'Плоскость через два ребра',native:'ConstructionPlaneFromTwoEdgesCommand',fields:[base,parallel],build:f=>byEdges(f.line(0),f.line(1))},
  aligned:{title:'Плоскость через ребро параллельно/перпендикулярно другому ребру',
    fields:[base,edge('Ребро 2','0 0 0; 0 30 0'),num('Параллельно (0) или перпендикулярно (1)',0)],build:f=>{
      const [p,u]=f.line(0),[,v]=f.line(1);
      if(!f.n(2))return planar(p,cross(u,v));
      if(f.n(2)!==1||Math.abs(dot(u,v))>1e-7)throw Error('Проверьте режим и направление рёбер');
      return planar(p,v);
    }},
  along:{title:'Нормальная плоскость',native:'ConstructionPlaneAlongPathCommand',fields:[path(),position],build:f=>planar(...along(f.list(0),f.n(1)))},
  tangent:{title:'Касательная плоскость',native:'ConstructionTangentPlaneCommand',
    fields:[edge('Ось цилиндра','0 0 0; 0 0 20'),num('Радиус, мм',10),num('Угол, °',0)],build:f=>{
      const [p,d]=f.line(0),u=planar(p,d).plane!.u,n=rotate(u,d,f.rad(2));
      return planar(add(p,scale(n,f.pos(1))),n);
    }},
  touch:{title:'Плоскость, касательная к грани в точке',fields:[pt('Точка касания','10 0 0'),dir('Нормаль поверхности','1 0 0')],build:f=>planar(f.v(0),f.v(1))},
  axis:{title:'Ось через две точки',native:'ConstructionAxisThroughTwoPointsCommand',fields:[a,b],build:f=>axis(f.v(0),sub(f.v(1),f.v(0)))},
  cross:{title:'Ось на пересечении двух плоскостей',native:'ConstructionAxisFromTwoPlanesCommand',fields:[first,second],build:f=>axis(...intersection(f.plane(0),f.plane(1)))},
  edge:{title:'Ось через ребро',native:'ConstructionAxisThroughEdgeCommand',fields:[edge()],build:f=>axis(...f.line(0))},
  direct:{title:'Ось через точку по направлению',fields:[pt(),dir()],build:f=>axis(f.v(0),f.v(1))},
  cone:{title:'Ось конической поверхности',native:'ConstructionAxisThroughCylinderCommand',fields:[pt('Центр основания'),pt('Центр второго сечения','0 0 20')],build:f=>axis(f.v(0),sub(f.v(1),f.v(0)))},
  face:{title:'Ось перпендикулярно грани',native:'ConstructionAxisNormalToFaceCommand',fields:[plane('Грань'),pt()],build:f=>axis(f.v(1),f.plane(0)[1])},
  point:{title:'Точка по координатам',fields:[pt()],build:f=>dots(f.v(0))},
  vertex:{title:'Точка в вершине',native:'ConstructionPointFromPointCommand',fields:[['Вершина','vertex','0 0 0']],build:f=>dots(f.v(0))},
  crossing:{title:'Точка пересечения рёбер',native:'ConstructionPointThroughTwoEdgesCommand',
    fields:[base,edge('Ребро 2','20 -10 0; 20 10 0')],build:f=>{
      const [p,u]=f.line(0),[q,v]=f.line(1);
      const n=cross(v,unit(cross(u,v))),r=intersectPlane([p,u],[q,n]);
      if(length(cross(v,sub(r,q)))>1e-6)throw Error('Скрещивающиеся рёбра');
      return dots(r);
    }},
  triple:{title:'Точка пересечения трёх плоскостей',native:'ConstructionPointFromThreePlanesCommand',
    fields:[first,second,plane('Плоскость 3','0 0 0; 1 0 0')],build:f=>dots(intersectPlane(intersection(f.plane(0),f.plane(1)),f.plane(2)))},
  center:{title:'Центр окружности',native:'ConstructionPointFromCircleOrSphereCommand',fields:[circle],build:f=>{
    const [p]=f.line(0);return dots(p);
  }},
  pierce:{title:'Точка пересечения ребра и плоскости',native:'ConstructionPointAtEdgeAndPlaneCommand',
    fields:[edge(),plane('Плоскость','10 0 0; 1 0 0')],build:f=>dots(intersectPlane(f.line(0),f.plane(1)))},
  pathPoint:{title:'Точка на траектории',native:'ConstructionPointAlongPathCommand',fields:[path(),position],build:f=>dots(along(f.list(0),f.n(1))[0])},
  frame:{title:'Локальная система координат',native:'CoordinateSystemCommand',fields:[pt('Начало'),dir('Ось X','1 0 0'),dir('Направление в XY','0 1 0')],build:f=>{
    const p=f.v(0),x=unit(f.v(1)),z=unit(cross(x,f.v(2))),y=cross(z,x);
    const ends=[x,y,z].map(t=>add(p,scale(t,15)));
    return {plane:{origin:p,u:x,v:y,normal:z},paths:ends.map(q=>[p,q]),labels:ends.map((q,i)=>[q,'XYZ'[i]])};
  }},
};
