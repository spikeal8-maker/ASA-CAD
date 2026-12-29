import {add,along,count,cross,dot,length,mix,num,path,pt,sample,scale,sub,textField,unit,
  type V,type Tools,type Values} from './geometry';
import {spline} from './curves';
import {outline,patch,planarLoop,strip} from './sheets';

function wrap(p:V,r:number,q:V):V{
  const a=q[0]/r;
  return add(p,[r*Math.cos(a),r*Math.sin(a),q[1]]);
}
function polynomial(s:string){
  const values=s.trim().split(/\s+/).map(v=>Number(v.replace(',','.')));
  if(values.length>12||!values.every(Number.isFinite))throw Error('Введите до 12 коэффициентов через пробел');
  return (t:number)=>values.reduceRight((n,c)=>n*t+c,0);
}
function fit(f:Values){
  const pts=f.list(0,3),p=scale(pts.reduce(add),1/pts.length);
  let xx=0,yy=0,xy=0,xz=0,yz=0;
  for(const a of pts){
    const [x,y,z]=sub(a,p);
    xx+=x*x;yy+=y*y;xy+=x*y;xz+=x*z;yz+=y*z;
  }
  const d=xx*yy-xy*xy;
  if(Math.abs(d)<1e-8)throw Error('Неоднозначная плоскость. Проверьте разброс точек по X и Y');
  const z=(x:number,y:number)=>p[2]+((x-p[0])*(xz*yy-yz*xy)+(y-p[1])*(yz*xx-xz*xy))/d;
  const x=pts.map(q=>q[0]),y=pts.map(q=>q[1]);
  const [a,b,c,h]=[Math.min(...x),Math.max(...x),Math.min(...y),Math.max(...y)];
  const deviation=Math.max(...pts.map(([i,j,k])=>Math.abs(k-z(i,j))));
  if(f.raw.length===2&&deviation>f.pos(1))throw Error('Отклонение '+deviation.toFixed(3)+' мм превышает допуск');
  return {...patch([[a,c,z(a,c)],[b,c,z(b,c)],[b,h,z(b,h)],[a,h,z(a,h)]]),points:pts};
}
const cloud=path('Облако XYZ','0 0 0; 20 0 10; 20 20 9; 10 5 5; 0 20 0');
const cylinder=[pt('Центр цилиндра'),num('Радиус, мм',20)];
const boundaries=[path('Первая граница',outline),path('Вторая граница','-20 12 0; 20 12 0; 20 24 10; -20 24 10')];
function stitch(f:Values){
  const a=planarLoop(f.list(0,3)).pts,b=planarLoop(f.list(1,3)).pts;
  const near=(a:V,b:V)=>length(sub(a,b))<1e-7;
  const i=a.findIndex((v,i)=>b.some((w,j)=>near(w,a[(i+1)%a.length])&&near(v,b[(j+1)%b.length])));
  if(i<0)throw Error('Укажите общую кромку с противоположным обходом');
  const j=b.findIndex(v=>near(v,a[(i+1)%a.length]));
  const loop=[...a.slice(i+1),...a.slice(0,i+1)];
  const tail=Array.from({length:b.length-2},(_,k)=>b[(j+k+2)%b.length]);
  return {paths:[[...loop,...tail,a[(i+1)%a.length]]],faces:[a,b]};
}
export const derived:Tools={
  stitch:{title:'Сшивка поверхностей',native:'FusionSurfaceStitchCommand',fields:boundaries,build:stitch},
  unstitch:{title:'Расшить',native:'FusionSurfaceUnStitchCommand',fields:boundaries,build:f=>{
    const {faces}=stitch(f);return {faces,paths:faces.map(p=>[...p,p[0]])};
  }},
  untrim:{title:'Восстановление поверхности',native:'FusionSurfaceUntrimCommand',fields:[path('Исходная граница до обрезки',outline)],build:f=>patch(f.list(0,3))},
  fromCloud:{title:'Поверхность по пласту точек',fields:[cloud],build:fit},
  fit:{title:'Подгонка поверхности',fields:[cloud,num('Допуск Z, мм',1)],build:fit},
  wrapped:{title:'Свернутая кривая',fields:[path('Развёртка XY'),...cylinder],build:f=>{
    const v=f.list(0);
    if(v.some(p=>Math.abs(p[2])>1e-6))throw Error('Укажите точки на плоскости XY');
    return {paths:[sample(96,t=>wrap(f.v(1),f.pos(2),along(v,t*100)[0]))]};
  }},
  unwrapped:{title:'Развернутая кривая',fields:[path('Кривая на цилиндре','20 0 0; 0 20 5; -20 0 10'),...cylinder],build:f=>{
    const p=f.v(1),r=f.pos(2);
    let last=0;
    return {paths:[f.list(0).map((q,i):V=>{
      const [x,y,z]=sub(q,p);
      if(Math.abs(Math.hypot(x,y)-r)>1e-5)throw Error('Точка находится вне цилиндра');
      let a=Math.atan2(y,x);
      if(i)a+=2*Math.PI*Math.round((last-a)/(2*Math.PI));
      last=a;
      return [r*a,z,0];
    })]};
  }},
  onCylinder:{title:'Сплайн на поверхности',fields:[path('Параметры на цилиндре (дуга, высота, 0)'),...cylinder],build:f=>{
    const pts=f.list(0,3);if(pts.some(v=>v[2]))throw Error('Укажите две координаты и ноль');
    return {paths:[spline(pts).paths[0].map(q=>wrap(f.v(1),f.pos(2),q))]};
  }},
  byRule:{title:'Кривая по закону',fields:[textField('X · коэффициенты от t⁰','0 40'),textField('Y · коэффициенты от t⁰','0 80 -80'),
    textField('Z · коэффициенты от t⁰','0 0 5'),num('Начало t',0),num('Конец t',1),num('Шагов',64)],build:f=>{
    const rules=f.raw.slice(0,3).map(polynomial),a=f.n(3),b=f.n(4);
    if(a===b)throw Error('Укажите разные границы параметра');
    return {paths:[sample<V>(count(f.n(5),2,127),q=>rules.map(rule=>rule(a+(b-a)*q)) as unknown as V)]};
  }},
  iso:{title:'Изопараметрическая кривая',fields:[path('Начальное сечение'),path('Конечное сечение','0 20 0; 20 32 10; 40 20 0'),num('Параметр V, %',50)],build:f=>{
    const a=f.list(0),b=f.list(1),t=f.n(2)/100;
    if(t<0||t>1||a.length!==b.length)throw Error('Точки сечений должны соответствовать. Параметр от 0 до 100 %');
    return {paths:[a.map((p,i)=>mix(p,b[i],t))]};
  }},
  byCurves:{title:'Сплайн по объектам',fields:[path('Первая кривая'),path('Вторая кривая','40 0 0; 60 -10 0; 80 0 0')],build:f=>{
    const a=f.list(0),b=f.list(1);
    return spline([...a,...length(sub(a.at(-1)!,b[0]))<1e-7?b.slice(1):b]);
  }},
  corner:{title:'Скругление',fields:[path('Профиль двух плоскостей'),num('Радиус, мм',5),num('Ширина, мм',20)],build:f=>{
    const [p,q,r]=f.list(0,3,3),u=unit(sub(p,q)),v=unit(sub(r,q)),n=unit(cross(u,v));
    const a=Math.acos(dot(u,v))/2,rad=f.pos(1),arm=rad/Math.tan(a);
    if(arm>=Math.min(length(sub(p,q)),length(sub(r,q))))throw Error('Уменьшите радиус');
    const center=add(q,scale(unit(add(u,v)),rad/Math.sin(a)));
    const from=sub(add(q,scale(u,arm)),center),to=sub(add(q,scale(v,arm)),center);
    const line=[p,...sample(24,t=>add(center,scale(unit(mix(from,to,t)),rad))),r];
    return strip([line,line.map(p=>add(p,scale(n,f.pos(2))))]);
  }},
};
