import {add,angle,circle,cross,dir,dot,edge,length,mix,num,path,pt,rotate,sample,scale,sub,
  textField,unit,type Geometry,type Tools,type V} from './geometry';

const fmt=(n:number)=>String(+n.toFixed(3));
const label=(p:V,s:string):[V,string]=>[p,s];
function perpendicular(v:V){
  const u=unit(v);
  return unit(cross(Math.abs(u[2])<.95?[0,0,1]:[0,1,0],u));
}
export function distance(a:V,b:V,h:number):Geometry{
  const v=scale(perpendicular(sub(b,a)),h),p=add(a,v),q=add(b,v);
  return {paths:[[a,p],[q,b]],tips:[[p,q]],labels:[label(mix(p,q,.5),fmt(length(sub(a,b))))]};
}
function radial(p:V,q:V,diameter:boolean):Geometry{
  const r=length(sub(q,p));unit(sub(q,p));
  return {paths:[[diameter?sub(p,sub(q,p)):p,q]],labels:[label(q,(diameter?'Ø':'R')+fmt(diameter?2*r:r))]};
}
function angular(a:V,p:V,b:V,radius:number,arc=false):Geometry{
  const u=sub(a,p),v=sub(b,p),n=unit(cross(u,v)),t=angle(u,v);
  if(arc&&Math.abs(length(u)-length(v))>1e-6)throw Error('Радиусы не совпадают');
  const points=sample(24,s=>add(p,rotate(scale(unit(u),radius),n,s*t)));
  return {paths:[[a,points[0]],[points[24],b]],tips:[points],labels:[label(points[12],arc?'⌒ '+fmt(length(u)*t):fmt(180*t/Math.PI)+'°')]};
}
const leg=edge('Концы отрезка'),gap=num('Отступ, мм',8);
export const annotations:Tools={
  linear:{title:'Линейный размер',fields:[leg,gap],build:f=>{const [a,b]=f.list(0,2,2);return distance(a,b,f.n(1));}},
  angular:{title:'Угловой размер',fields:[path('Точка, вершина и точка'),num('Радиус дуги, мм',10)],build:f=>{
    const [a,p,b]=f.list(0,3,3);return angular(a,p,b,f.pos(1));
  }},
  arcLength:{title:'Размер дуги окружности',fields:[path('Начало, центр, конец','20 0 0; 0 0 0; 0 20 0'),gap],build:f=>{
    const [a,p,b]=f.list(0,3,3);return angular(a,p,b,length(sub(a,p))+f.pos(1),true);
  }},
  diameter:{title:'Диаметральный размер',fields:[circle],build:f=>{const [a,b]=f.list(0,2,2);return radial(a,b,true);}},
  radius:{title:'Радиальный размер',fields:[circle],build:f=>{const [a,b]=f.list(0,2,2);return radial(a,b,false);}},
  chainDim:{title:'Линейный цепной размер',fields:[path('Точки размерной цепи','0 0 0; 20 0 0; 50 0 0'),gap],build:f=>{
    const v=f.list(0,3),items=v.slice(1).map((b,i)=>distance(v[i],b,f.n(1)));
    return {paths:items.flatMap(d=>d.paths),tips:items.flatMap(d=>d.tips!),labels:items.flatMap(d=>d.labels!)};
  }},
  breakDim:{title:'Линейный с обрывом',fields:[leg,gap],build:f=>{
    const [a,b]=f.list(0,2,2),d=distance(a,b,f.n(1)),[p,q]=d.tips![0];
    const end=mix(p,q,.74),step=scale(unit(sub(q,p)),1.5),side=scale(perpendicular(step),1.5);
    d.paths=[[a,p]];d.tips=[[p,end,add(end,add(step,side)),add(end,sub(scale(step,2),side)),add(end,scale(step,3))]];
    return d;
  }},
  angularChain:{title:'Угловой с общей размерной линией',fields:[pt('Вершина'),path('Точки лучей','25 0 0; 20 20 0; 0 25 0'),num('Радиус, мм',14)],build:f=>{
    const v=f.list(1,3),items=v.slice(1).map((b,i)=>angular(v[i],f.v(0),b,f.pos(2)));
    return {paths:items.flatMap(d=>d.paths),tips:items.flatMap(d=>d.tips!),labels:items.flatMap(d=>d.labels!)};
  }},
  centerline:{title:'Осевая линия',fields:[leg,num('Выход за край, мм',4)],build:f=>{
    const [a,b]=f.list(0,2,2),d=scale(unit(sub(b,a)),f.pos(1));
    return {paths:[[sub(a,d),add(b,d)]]};
  }},
  autoaxis:{title:'Автоосевая',fields:[circle,dir('Нормаль окружности'),num('Выход за край, мм',4)],build:f=>{
    const [a,b]=f.list(0,2,2),u=unit(sub(b,a)),n=unit(f.v(1));
    if(Math.abs(dot(u,n))>1e-5)throw Error('Радиус должен быть перпендикулярен нормали');
    const r=length(sub(b,a))+f.pos(2);
    return {paths:[u,cross(n,u)].map(v=>[sub(a,scale(v,r)),add(a,scale(v,r))])};
  }},
  label:{title:'Надпись',fields:[pt(),textField('Текст','Деталь')],build:f=>({paths:[],labels:[label(f.v(0),f.raw[1])]})},
  table:{title:'Таблица',fields:[pt('Верхний левый угол'),textField('Строки, ячейки через |','Поз.|Кол.\n1|2')],build:f=>{
    const rows=f.raw[1].split('\n').map(row=>row.split('|'));
    if(rows.length>20||rows.some(row=>row.length>8))throw Error('Максимум 20 строк и 8 столбцов');
    return {paths:[],labels:[label(f.v(0),f.raw[1])]};
  }},
};
for(const [id,title,example,prefix,native] of [
  ['leader','Линия-выноска','Обработать','','LeaderLineNoteCommand'],
  ['position','Обозначение позиции','1',''],
  ['tolerance','Допуск формы','0,02 | А','⏥ | '],
  ['rough','Шероховатость','3,2','Ra '],
  ['datum','База','А',''],
  ['sign','Знаки','⌀',''],
  ['thread','Условное изображение резьбы','М10×1,5','','HoleThreadNoteCommand'],
]){
  annotations[id]={title,native,fields:[pt('Выноска'),pt('Полка','20 15 0'),textField('Значение',example)],build:f=>{
    const [a,b]=[f.v(0),f.v(1)];unit(sub(b,a));
    const paths=[[a,b,add(b,[12,0,0])]];
    if(id==='datum')paths.push([a,add(a,[-1.5,2,0]),add(a,[1.5,2,0]),a]);
    if(id==='rough')paths.push([add(b,[-4,1,0]),add(b,[-2,-2,0]),add(b,[1,4,0])]);
    if(id==='thread'){
      const d=Number(f.raw[2].match(/^[МM](\d+(?:[.,]\d+)?)/i)?.[1].replace(',','.'));
      if(!(d>0))throw Error('Укажите метрическую резьбу, например М10×1,5');
      paths.push(sample<V>(48,t=>add(a,[.43*d*Math.cos(1.5*Math.PI*t),.43*d*Math.sin(1.5*Math.PI*t),0])));
    }
    return {paths,points:[a],labels:[label(b,prefix+f.raw[2])]};
  }};
}
