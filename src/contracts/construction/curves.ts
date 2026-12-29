import {add,along,count,cross,dir,dot,dots,length,mix,num,path,plane,pt,rotate,
  sample,scale,sub,unit,type Tools,type V} from './geometry';

function wire(line:V[]){
  if(line.some((p,i)=>i>0&&length(sub(p,line[i-1]))<1e-8))throw Error('Совпадающие точки кривой');
  return {paths:[line]};
}
function slice(line:V[],start:number,end:number){
  if(start>=end)throw Error('Конец участка должен быть после начала');
  const sizes=line.slice(1).map((p,i)=>length(sub(p,line[i])));
  const total=sizes.reduce((a,b)=>a+b,0);
  let d=0;
  const middle=line.slice(1,-1).filter((_,i)=>{d+=sizes[i]*100/total;return d>start+1e-8&&d<end-1e-8;});
  return wire([along(line,start)[0],...middle,along(line,end)[0]]);
}
export function arcAt(a:V,b:V,c:V){
  const u=sub(b,a),v=sub(c,a),n=unit(cross(u,v));
  const offset=scale(add(scale(cross(n,u),dot(v,v)),scale(cross(v,n),dot(u,u))),.5/length(cross(u,v)));
  const center=add(a,offset),from=sub(a,center),to=sub(c,center);
  let angle=Math.atan2(dot(n,cross(from,to)),dot(from,to));
  if(angle<0)angle+=Math.PI*2;
  return {size:length(from)*angle,at:(t:number)=>add(center,rotate(from,n,t*angle))};
}
export function splineAt(points:V[],i:number){
  const a=points[i-1],b=points[i];
  const t0=scale(sub(b,points[i-2]??a),.5),t1=scale(sub(points[i+1]??b,a),.5);
  return (t:number)=>add(mix(a,b,t*t*(3-2*t)),add(scale(t0,t*(t-1)**2),scale(t1,t*t*(t-1))));
}
export function conicAt(a:V,b:V,c:V,w:number){
  return (t:number)=>{
    const x=(1-t)**2,y=2*t*(1-t)*w,z=t*t;
    return scale(add(add(scale(a,x),scale(b,y)),scale(c,z)),1/(x+y+z));
  };
}
export const helixAt=(p:V,r:number,h:number,n:number)=>(t:number)=>
  add(p,[r*Math.cos(t*n*Math.PI*2),r*Math.sin(t*n*Math.PI*2),h*t*n]);
export function spline(points:V[]){
  const line:V[]=[points[0]];
  for(let i=1;i<points.length;i++){
    line.push(...sample(12,splineAt(points,i)).slice(1));
  }
  return wire(line);
}
export const curves:Tools={
  segment:{title:'Отрезок по координатам',fields:[pt('Начало'),pt('Конец','30 20 10')],build:f=>wire([f.v(0),f.v(1)])},
  chain:{title:'Ломаная',fields:[path()],build:f=>wire(f.list(0))},
  contour:{title:'Контур',fields:[path()],build:f=>{
    const v=f.list(0,3);return wire(length(sub(v[0],v[v.length-1]))<1e-8?v:[...v,v[0]]);
  }},
  spline:{title:'Сплайн по точкам',fields:[path()],build:f=>spline(f.list(0,3))},
  conic:{title:'Коническая кривая по вершинам',fields:[path('Три вершины'),num('Вес средней вершины',.707107)],build:f=>{
    const [a,b,c]=f.list(0,3,3),w=f.pos(1);
    unit(cross(sub(b,a),sub(c,a)));
    return wire(sample(80,conicAt(a,b,c,w)));
  }},
  arc:{title:'Дуга по трем точкам',fields:[path('Начало, точка дуги и конец')],build:f=>{
    const [a,b,c]=f.list(0,3,3);return wire(sample(64,arcAt(a,b,c).at));
  }},
  helix:{title:'Спираль цилиндрическая',fields:[pt('Начало оси'),num('Радиус, мм',12),num('Шаг со знаком, мм',5),num('Витки',4)],build:f=>{
    const p=f.v(0),r=f.pos(1),h=f.n(2),n=f.pos(3);
    if(!h||n>100)throw Error('Задайте ненулевой шаг и до 100 витков');
    return wire(sample(Math.ceil(n*48),helixAt(p,r,h,n)));
  }},
  project:{title:'Проекционная кривая',fields:[path('Кривая','0 0 0; 20 10 5; 30 20 30'),plane()],build:f=>{
    const [p,n]=f.plane(1);
    return wire(f.list(0).map(v=>sub(v,scale(n,dot(n,sub(v,p))))));
  }},
  trim:{title:'Усечение кривой',fields:[path(),num('От, %',15),num('До, %',90)],build:f=>slice(f.list(0),f.n(1),f.n(2))},
  extend:{title:'Продление кривой',fields:[path(),num('Длина продолжения, мм',10)],build:f=>{
    const l=f.list(0),b=l[l.length-1];
    return wire([...l,add(b,scale(unit(sub(b,l[l.length-2])),f.pos(1)))]);
  }},
  offset:{title:'Эквидистанта кривой',fields:[path(),num('Смещение, мм',4),dir('Нормаль плоскости')],build:f=>{
    const line=f.list(0),d=f.n(1),n=unit(f.v(2));
    const sides=line.slice(1).map((p,i)=>{
      const u=unit(sub(p,line[i]));
      if(Math.abs(dot(u,n))>1e-6)throw Error('Кривая должна лежать в плоскости');
      return unit(cross(n,u));
    });
    return wire(line.map((p,i)=>{
      const u=sides[i-1]??sides[i],v=sides[i]??u,b=unit(add(u,v));
      return add(p,scale(b,d/dot(u,b)));
    }));
  }},
  round:{title:'Скругление кривых',fields:[path('Два отрезка с общей вершиной'),num('Радиус, мм',5)],build:f=>{
    const [p,q,r]=f.list(0,3,3),u=unit(sub(p,q)),v=unit(sub(r,q)),radius=f.pos(1);
    const n=unit(cross(v,u)),theta=Math.acos(dot(u,v)),t=radius/Math.tan(theta/2);
    if(t>=Math.min(length(sub(p,q)),length(sub(q,r))))throw Error('Уменьшите радиус');
    const center=add(q,scale(unit(add(u,v)),radius/Math.sin(theta/2))),a=sub(add(q,scale(u,t)),center);
    return wire([p,...sample(32,s=>add(center,rotate(a,n,s*(Math.PI-theta)))),r]);
  }},
  group:{title:'Группа точек по кривой',fields:[path(),num('Число точек',6)],build:f=>{
    const l=f.list(0);return dots(...sample(count(f.n(1),2,200)-1,t=>along(l,t*100)[0]));
  }},
  imported:{title:'Импортированная кривая',fields:[path('Координаты из TXT / XYZ')],build:f=>wire(f.list(0))},
  intersection:{title:'Кривая пересечения',fields:[plane('Первая плоскость'),plane('Вторая плоскость','0 0 0; 0 1 0'),num('Полудлина, мм',30)],build:f=>{
    const [p,u]=f.plane(0),[q,v]=f.plane(1),n=unit(cross(u,v)),d=cross(n,u);
    const a=add(p,scale(d,dot(v,sub(q,p))/dot(d,v)));
    return wire([sub(a,scale(n,f.pos(2))),add(a,scale(n,f.pos(2)))]);
  }},
  twoViews:{title:'Кривая по двум проекциям',fields:[path('Вид XY'),path('Вид XZ','0 0 0; 20 0 25; 40 0 15')],build:f=>{
    const l=f.list(0),r=f.list(1);
    if(l.length!==r.length||l.some((p,i)=>Math.abs(p[0]-r[i][0])>1e-6||p[2]||r[i][1]))throw Error('Нужны пары соответствующих точек XY и XZ с одинаковой X');
    return wire(l.map(([x,y],i)=>[x,y,r[i][2]]));
  }},
};
