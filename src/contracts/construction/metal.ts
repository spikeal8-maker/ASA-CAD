import {add,num,pt,sample,type V,type Values,type Geometry,type Tools} from './geometry';
import {strip} from './sheets';
import {corner} from './metalJoints';

// Cross sections of a constant-width strip. Each station tracks both
// material skins, so a 180-degree return is also a closed manifold.
type Pair=[number,number];
type Skin=[Pair,Pair];
function band(p:V,w:number,stations:Skin[]):Geometry{
  const row=([a,b]:Skin)=>[a,a,b,b,a].map(([x,z],i)=>add(p,[x,i===1||i===2?w:0,z]));
  const rows=stations.map(row),g=strip(rows);
  g.faces!.push(rows[0].slice(0,4).reverse(),rows.at(-1)!.slice(0,4));
  return g;
}
export const bendTypes=['flange','fold','hem','joinBend'];
export const flatTypes=['flatSheet','unbend'];
const fields=[pt('Начало листа'),num('Ширина, мм',25),num('Толщина, мм',1),num('Внутренний радиус, мм',2),
  num('Первая полка до касательной, мм',30),num('Вторая полка от касательной, мм',12),num('Угол гиба, °',90),num('K-фактор',.44)];
function folded(f:Values,flat:boolean,hem:boolean){
  const p=f.v(0),w=f.pos(1),t=f.pos(2),r=f.pos(3),a=f.pos(4),b=f.pos(5),rad=f.rad(6),k=f.n(7);
  if(rad<=0||rad>Math.PI||hem&&rad!==Math.PI)throw Error(hem?'Для подгиба нужен угол 180°':'Угол должен быть больше 0° и не больше 180°');
  if(k<0||k>1)throw Error('K-фактор должен быть от 0 до 1');
  const allowance=(r+k*t)*rad,total=a+b+allowance;
  if(flat){
    const g=band(p,w,[[[0,0],[0,t]],[[total,0],[total,t]]]);
    g.paths.push(...[a,a+allowance].map(x=>[add(p,[x,0,t]),add(p,[x,w,t])]));
    g.labels=[[add(p,[total/2,w,t]),'L = '+(+total.toFixed(3))+' мм']];
    return g;
  }
  const station=(q:number,s=0):Skin=>{
    const point=(d:number):Pair=>[a+d*Math.sin(q)+s*Math.cos(q),r+t-d*Math.cos(q)+s*Math.sin(q)];
    return [point(r+t),point(r)];
  };
  return band(p,w,[[[0,0],[0,t]],...sample(Math.ceil(rad*24/Math.PI),u=>station(u*rad)),station(rad,b)]);
}
const gap=num('Зазор, мм',1);
const plate=[pt('Начало листа'),num('Длина, мм',50),num('Ширина, мм',25),num('Толщина, мм',1)];
export const metal:Tools={
  sheetCorner:corner,
  joinBend:{title:'Соединить сгибом',native:'FusionJoinByBendCommand',fields,build:f=>folded(f,false,false)},
  sheet:{title:'Преобразовать в листовую деталь',native:'ConvertToSheetMetalCmd',fields:plate,build:f=>{
    const w=f.pos(1),h=f.pos(2),t=f.pos(3);
    if(t>=Math.min(w,h))throw Error('Толщина должна быть меньше длины и ширины листа');
    return band(f.v(0),h,[[[0,0],[0,t]],[[w,0],[w,t]]]);
  }},
  sheetLoft:{title:'Полка по сечениям',native:'FusionSheetMetalLoftCommand',fields:[
    pt('Центр снизу'),num('Нижний диаметр, мм',50),num('Верхний диаметр, мм',30),num('Высота, мм',30),num('Толщина по нормали, мм',1),gap],
    build:f=>{
      const p=f.v(0),r=f.pos(1)/2,b=f.pos(2)/2,h=f.pos(3),t=f.pos(4)*Math.hypot(h,r-b)/h;
      const delta=f.pos(5)/Math.min(r-t,b-t);
      if(t>=Math.min(r,b)||delta>=Math.PI)throw Error('Зазор или толщина слишком велики');
      return cappedCone(p,r,b,h,t,delta);
    }},
  cutRip:{title:'Разрез листа',native:'FusionSheetMetalRipCommand',fields:[pt('Начало прорези','0 -25 -1'),gap,num('Длина, мм',50),num('Глубина, мм',5)],build:f=>{
    const w=f.pos(1),t=f.pos(3);
    return band(f.v(0),f.pos(2),[[[0,0],[0,t]],[[w,0],[w,t]]]);
  }},
  snapFit:{title:'Защёлка',native:'FusionSnapFitCommand',fields:[pt('Основание'),num('Ширина, мм',7),num('Толщина, мм',2),
    num('Высота стержня, мм',14),num('Вылет крючка, мм',2),num('Высота скоса, мм',4)],build:f=>{
    const t=f.pos(2),h=f.pos(3),d=f.pos(4),q=f.pos(5);
    const p=f.v(0),w=f.pos(1);
    const loop=[[0,0],[t,0],[t,h],[t+d,h],[t+d,h+.2*q],[t,h+q],[0,h+q],[0,0]];
    const [a,b]=[0,w].map(y=>loop.map(([x,z])=>add(p,[x,y,z])));
    const g=strip([a,b]);
    for(const [i,j,k] of [[0,1,2],[0,2,6],[2,5,6],[2,3,4],[2,4,5]])g.faces!.push([a[k],a[j],a[i]],[b[i],b[j],b[k]]);
    return g;
  }},
};
function cappedCone(p:V,r:number,b:number,h:number,t:number,delta:number){
  const rows=sample(36,u=>{
    const angle=(Math.PI*2-delta)*u;
    const at=(d:number,z:number)=>add(p,[Math.cos(angle)*d,Math.sin(angle)*d,z]);
    return [at(r,0),at(b,h),at(b-t,h),at(r-t,0),at(r,0)];
  });
  const result=strip(rows);
  result.faces!.push(rows[0].slice(0,-1).reverse(),rows.at(-1)!.slice(0,-1));
  return result;
}
for(const [id,title,native] of [
  ['flange','Полка по основанию','FusionSheetMetalFlangeCommand'],['fold','Сгиб','SheetMetalFoldCmd'],
  ['hem','Подгиб','FusionSheetMetalHemFlangeCommand'],
  ['flatSheet','Создать развёртку','FusionSheetMetalFlatPatternCmd'],['unbend','Разогнуть','FusionSheetmetalUnfoldCommand'],
]){
  metal[id]={title,native,fields:id==='hem'?fields.map((f,i)=>i===6?num('Угол подгиба, °',180):f):fields,
    build:f=>folded(f,flatTypes.includes(id),id==='hem')};
}
