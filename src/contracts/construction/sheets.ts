import {add,along,count,cross,dir,dot,edge,length,mix,num,path,pt,rotate,sample,scale,sub,unit,
  type V,type Geometry,type Tools} from './geometry';

export const outline='-20 -12 0; 20 -12 0; 20 12 0; -20 12 0';
export const upper='-10 -8 16; 10 -8 16; 10 8 16; -10 8 16';
const low=path('Первое сечение','-20 0 0; 0 0 6; 20 0 0');
const high=path('Второе сечение','-20 20 0; 0 20 15; 20 20 0');
const rim=path('Плоская граница',outline);
export function strip(rows:V[][]):Geometry{
  const columns=rows[0].map((_,i)=>rows.map(row=>row[i]));
  if(rows.some(r=>r.length!==columns.length))throw Error('На сечениях нужно одинаковое число точек');
  const faces:V[][]=[];
  for(let i=1;i<rows.length;i++){
    for(let j=1;j<columns.length;j++){
      const a=rows[i-1][j-1],b=rows[i-1][j],c=rows[i][j],d=rows[i][j-1];
      if(length(cross(sub(b,a),sub(c,a)))>1e-8)faces.push([a,b,c]);
      if(length(cross(sub(c,a),sub(d,a)))>1e-8)faces.push([a,c,d]);
    }
  }
  if(!faces.length||faces.length>2048)throw Error('Проверьте площадь или уменьшите число точек');
  return {paths:[...rows,...columns],faces};
}
export function planarLoop(line:V[]){
  const p=line[0],pts=length(sub(p,line.at(-1)!))<1e-7?line.slice(0,-1):line;
  if(pts.length<3)throw Error('Нужно не менее трёх вершин');
  const n=unit(cross(sub(pts[1],p),sub(pts[2],p)));
  if(pts.some(v=>Math.abs(dot(sub(v,p),n))>1e-5))throw Error('Граница должна быть плоской');
  return {pts,n};
}
export function patch(line:V[],offset=0,reverse=false):Geometry{
  const {pts,n}=planarLoop(line);
  const a=pts.map(p=>add(p,scale(n,offset)));
  if(reverse)a.reverse();
  const center=scale(a.reduce(add),1/a.length);
  const tip=add(center,scale(n,reverse?-8:8));
  return {faces:[a],paths:[[...a,a[0]],[center,tip]],labels:[[tip,'N']]};
}
function trim(line:V[],p:V,n:V){
  const vertices:V[]=[];
  const {pts}=planarLoop(line);
  pts.forEach((v,i)=>{
    const end=pts[(i+1)%pts.length],from=dot(sub(v,p),n),to=dot(sub(end,p),n);
    if(from>=0)vertices.push(v);
    if(from*to<0)vertices.push(mix(v,end,from/(from-to)));
  });
  if(vertices.length<3)throw Error('Граница целиком удаляется');
  return vertices;
}
export const sheets:Tools={
  extruded:{title:'Поверхность выдавливания',native:'SurfaceExtrude',
    fields:[path('Профиль'),dir(),num('Длина, мм',20)],build:f=>{
      const a=f.list(0),d=scale(unit(f.v(1)),f.n(2));
      return strip([a,a.map(p=>add(p,d))]);
    }},
  revolved:{title:'Поверхность вращения',native:'SurfaceRevolve',
    fields:[path('Профиль','14 0 0; 8 0 15; 10 0 25'),edge('Ось','0 0 0; 0 0 20'),num('Угол, °',270)],build:f=>{
      const a=f.list(0),[p,d]=f.line(1),r=f.rad(2);
      if(Math.abs(r)>2*Math.PI)throw Error('Задайте угол в пределах одного оборота');
      return strip(sample<V[]>(32,t=>a.map(v=>add(p,rotate(sub(v,p),d,r*t)))));
    }},
  swept:{title:'Поверхность по траектории',native:'SurfaceSweep',
    fields:[path('Профиль'),path('Траектория переноса','0 0 0; 0 0 20; 10 0 26')],build:f=>{
      const a=f.list(0),track=f.list(1);
      return strip(track.map(v=>a.map(p=>add(p,sub(v,track[0])))));
    }},
  lofted:{title:'Поверхность по сечениям',native:'SurfaceLoft',fields:[low,high],build:f=>strip([f.list(0),f.list(1)])},
  ruled:{title:'Линейчатая поверхность',native:'FusionSurfaceRuledCommand',
    fields:[path('Направляющая'),dir(),num('Длина образующих, мм',20),num('Наклон, °',15)],build:f=>{
      const a=f.list(0),n=unit(f.v(1)),t=f.rad(3);
      return strip([a,a.map((p,i)=>{
        const tangent=sub(a[i+1]??p,a[i-1]??p);
        return add(p,scale(rotate(n,tangent,t),f.pos(2)));
      })]);
    }},
  patch:{title:'Заплатка',native:'FusionSurfacePatchCommand',fields:[rim],build:f=>patch(f.list(0,3))},
  reverse:{title:'Обратить нормаль',native:'FusionSurfaceReverseNormalCommand',fields:[rim],build:f=>patch(f.list(0,3),0,true)},
  parallelSheet:{title:'Эквидистанта поверхности',native:'FusionSurfaceOffsetCommand',
    fields:[rim,num('Смещение, мм',5)],build:f=>patch(f.list(0,3),f.n(1))},
  cutSheet:{title:'Усечение поверхности',native:'FusionSurfaceTrimCommand',
    fields:[rim,pt('Точка отсечения'),dir('Сохраняемая сторона','1 0 0')],build:f=>patch(trim(f.list(0,3),f.v(1),unit(f.v(2))))},
  splitSheet:{title:'Разбиение поверхности',fields:[rim,pt('Точка сечения'),dir('Нормаль','1 0 0')],build:f=>{
    const pieces=[1,-1].map(k=>patch(trim(f.list(0,3),f.v(1),scale(unit(f.v(2)),k))));
    return {faces:pieces.flatMap(p=>p.faces!),paths:pieces.flatMap(p=>p.paths)};
  }},
  extended:{title:'Продление поверхности',native:'FusionExtendCommand',
    fields:[rim,num('Номер ребра',2),num('Продление, мм',10)],build:f=>{
      const {pts,n}=planarLoop(f.list(0,3)),i=count(f.n(1),1,pts.length)-1,j=(i+1)%pts.length;
      const d=scale(unit(cross(sub(pts[j],pts[i]),n)),f.pos(2));
      return patch(pts.map((p,k)=>k===i||k===j?add(p,d):p));
    }},
  net:{title:'Поверхность по сети точек',fields:[path('Точки по строкам',outline+'; '+upper),num('Точек в строке',4)],build:f=>{
    const pts=f.list(0,4),m=count(f.n(1),2,64);
    if(pts.length%m)throw Error('Заполните все строки по числу столбцов');
    return strip(Array.from({length:pts.length/m},(_,i)=>pts.slice(i*m,(i+1)*m)));
  }},
  bridge:{title:'Поверхность соединения',fields:[low,high,num('Подъём, мм',6)],build:f=>{
    const a=f.list(0),b=f.list(1);
    return strip(sample<V[]>(16,t=>sample(20,q=>add(mix(along(a,100*q)[0],along(b,100*q)[0],t),[0,0,4*t*(1-t)*f.n(2)]))));
  }},
  netCurves:{title:'Поверхность по сети кривых',fields:[low,path('Среднее сечение','-20 10 0; 0 10 17; 20 10 0'),high],
    build:f=>strip([f.list(0),f.list(1),f.list(2)])},
  conicSheet:{title:'Поверхность конического сечения',fields:[low,high,path('Вершины','-20 10 8; 0 10 20; 20 10 8'),num('Вес',.7)],build:f=>{
    const a=f.list(0),b=f.list(1),c=f.list(2),weight=f.pos(3);
    if(b.length!==a.length||c.length!==a.length)throw Error('Проверьте количество точек в сечениях');
    return strip(sample<V[]>(20,t=>a.map((p,i)=>{
      const w=2*t*(1-t)*weight;
      return scale(add(add(scale(p,(1-t)**2),scale(c[i],w)),scale(b[i],t*t)),1/((1-t)**2+w+t*t));
    })));
  }},
  filletSheet:{title:'Поверхность скругления',fields:[edge('Линия сопряжения'),dir('Радиальное направление','0 1 0'),num('Радиус, мм',8),num('Угол, °',90)],build:f=>{
    const [a,b]=f.list(0,2,2),u=unit(sub(b,a)),d=scale(unit(f.v(1)),f.pos(2));
    if(Math.abs(dot(u,d))>1e-6||Math.abs(f.n(3))>180)throw Error('Радиус перпендикулярен оси. Угол до 180°');
    return strip(sample<V[]>(20,t=>[a,b].map(p=>add(p,rotate(d,u,f.rad(3)*t)))));
  }},
};
