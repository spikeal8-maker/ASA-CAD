import { angle, distance, polar, type DraftEntity, type DraftGeometry, type Point } from '../../../contracts/drafting';
import { add, delta, dot, fmt, isLinear, tau, translated, vertices } from './geometry';

export const editing={
  polarArray:'Выберите объект, укажите центр и общее число позиций с исходной.',
  divide:'Выберите отрезок, окружность или дугу и задайте число частей или расстояние от начала кривой.',
  explode:'Выберите прямоугольник, многоугольник или ломаную.',
  copyVector:'Выберите объект, затем укажите начальную и конечную точки переноса.',
  reflectLine:'Выберите объект, затем две точки оси симметрии.',
  move:'Укажите объект и введите смещение.', rotate:'Укажите объект. Поворот относительно указанной точки.',
  scale:'Укажите объект и коэффициент масштаба.',mirror:'Укажите объект. Выберите ось отражения.',
  array:'Выберите объект или группу. Задайте число позиций с учётом исходной и шаг по осям.', split:'Укажите точку разбиения на отрезке или дуге.',
  chamfer:'Укажите два отрезка с общим концом или угол прямоугольника.',
  fillet:'Укажите два отрезка с общим концом или угол прямоугольника.',
  horizontal:'Укажите отрезок. Первая точка останется на месте.',vertical:'Укажите отрезок. Первая точка останется на месте.',
  parallel:'Сначала образец, затем изменяемый отрезок.',perpendicular:'Сначала образец, затем изменяемый отрезок.',
  equal:'Сначала образец, затем изменяемый отрезок.',length:'Выберите кривую или замкнутый контур.',
};
export type EditOp=keyof typeof editing;
export function isEdit(op:string):op is EditOp {return Object.hasOwn(editing,op);}
export const defaultOptions={x:10,y:10,ox:0,oy:0,factor:2,angle:90,nx:2,ny:2,count:6,byLength:false,cut:10,sweep:360,axis:'vertical',copy:false};
export function transform(e:DraftEntity,op:EditOp,o:typeof defaultOptions):DraftGeometry[] {
  if(op==='polarArray'){
    if(!Number.isInteger(o.count)||o.count<2||o.count>500||!Number.isFinite(o.sweep)||o.sweep===0||Math.abs(o.sweep)>360)
      throw Error('Укажите 2–500 позиций и угол до 360°');
    const step=o.sweep/(Math.abs(o.sweep)===360?o.count:o.count-1);
    return Array.from({length:o.count-1},(_,i)=>transform(e,'rotate',{...o,angle:(i+1)*step})[0]);
  }
  if(op==='explode'){
    const points=vertices(e);
    if(!['polyline','rectangle','polygon'].includes(e.type)||points.length<3)throw Error('Выберите составной контур');
    if(e.hatch||e.solid)throw Error('Перед разбиением снимите штриховку или заливку');
    return points.slice(1).map((b,i)=>({type:'line',points:[points[i],b],style:e.style,layer:e.layer}));
  }
  if(op==='divide'){
    if(e.style==='auxiliary')throw Error('Для деления выберите конечную кривую');
    const [a,b,c]=e.points,n=o.count;
    if(o.byLength){
      const r=distance(a,b);
      const round=e.type==='arc'||e.type==='circle';
      if(!isLinear(e)&&!round||e.hatch||e.solid)throw Error('Выберите отрезок, окружность или дугу без заполнения');
      const length=round?r*(e.type==='arc'?(angle(a,c)-angle(a,b)+tau)%tau:tau):r;
      if(!(o.cut>1e-5&&o.cut<length-1e-5))throw Error('Введите расстояние внутри кривой длиной '+fmt(length)+' мм');
      const q=round?polar(a,r,angle(a,b)+o.cut/r):polar(a,o.cut,angle(a,b));
      if(e.type==='circle')return [[a,b,q],[a,q,b]].map(points=>({type:'arc',points,style:e.style,layer:e.layer}));
      return split(e,q);
    }
    if(!Number.isInteger(n)||n<2||n>500)throw Error('Допустимо от 2 до 500 частей');
    if(isLinear(e)){
      const at=(i:number):Point=>[a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n];
      return Array.from({length:n},(_,i)=>({...e,points:[at(i),at(i+1)]}));
    }
    if(!['circle','arc'].includes(e.type)||e.hatch||e.solid)throw Error('Выберите отрезок, окружность или дугу без штриховки и заливки');
    const t=angle(a,b),step=(c?(angle(a,c)-t+tau)%tau:tau)/n;
    const at=(i:number)=>polar(a,distance(a,b),t+step*i);
    return Array.from({length:n},(_,i)=>({type:'arc',style:e.style,layer:e.layer,points:[a,at(i),at(i+1)]}));
  }
  const change=(by:Point)=>translated(e,by);
  if(op==='move')return [change([o.x,o.y])];
  if(op==='array'){
    if(!Number.isInteger(o.nx)||!Number.isInteger(o.ny)||o.nx<1||o.ny<1||o.nx*o.ny>500||o.nx*o.ny<=1||
      o.nx>1&&o.x===0||o.ny>1&&o.y===0)throw Error('Нужно от 2 до 500 позиций с ненулевым шагом');
    return Array.from({length:o.nx*o.ny-1},(_,i)=>change([((i+1)%o.nx)*o.x,Math.floor((i+1)/o.nx)*o.y]));
  }
  if(e.source||e.links?.some(Boolean))throw Error('Измените геометрию, с которой связан размер');
  if(op==='scale' && !(o.factor>0))throw Error('Масштаб должен быть положительным');
  const center:Point=[o.ox,o.oy], turn=o.angle*Math.PI/180;
  const map=(p:Point):Point=>{
    if(op==='mirror')return o.axis==='vertical'?[2*o.ox-p[0],p[1]]:[p[0],2*o.oy-p[1]];
    if(op==='scale')return [o.ox+(p[0]-o.ox)*o.factor,o.oy+(p[1]-o.oy)*o.factor];
    return polar(center,distance(center,p),angle(center,p)+turn);
  };
  if(op==='rotate'&&e.type==='ellipse'&&o.angle%90!==0)throw Error('Поворот осевого эллипса кратен 90°');
  if(op==='rotate'&&e.type==='rectangle'&&o.angle%90!==0)return [{...e,type:'polyline',points:vertices(e).map(map)}];
  const points=e.points.map(map);
  if(op==='mirror'&&e.type==='arc')[points[1],points[2]]=[points[2],points[1]];
  if(e.type==='text'&&op==='rotate')return [{...e,points,lettering:{...e.lettering,rotation:((e.lettering?.rotation??0)+o.angle)%360}}];
  return [{...e,points}];
}
export function orient(e:DraftEntity,op:EditOp,ref?:DraftEntity) {
  if(!isLinear(e)||ref&&!isLinear(ref))throw Error('Нужны прямолинейные отрезки');
  const [a,b]=e.points, t=angle(a,b), base=ref?angle(ref.points[0],ref.points[1]):0;
  let target=op==='equal'?t:op==='vertical'?Math.PI/2:op==='perpendicular'?base+Math.PI/2:base;
  if(Math.cos(target-t)<0)target+=Math.PI;
  const size=op==='equal'&&ref?distance(ref.points[0],ref.points[1]):distance(a,b);
  return {...e,points:[a,polar(a,size,target)]};
}
export function split(e:DraftEntity,p:Point):DraftGeometry[] {
  const [a,b,c]=e.points;
  if(e.type==='arc'){
    const sweep=(angle(a,c)-angle(a,b)+tau)%tau;
    if((angle(a,p)-angle(a,b)+tau)%tau>=sweep)throw Error('Укажите точку внутри дуги');
    const q=polar(a,distance(a,b),angle(a,p));
    return [{...e,points:[a,b,q]},{...e,points:[a,q,c]}];
  }
  if(!isLinear(e))throw Error('Укажите отрезок или дугу');
  const t=angle(a,b), d=dot(delta(a,p),polar([0,0],1,t));
  if(d<=0||d>=distance(a,b))throw Error('Укажите точку внутри отрезка');
  const q=polar(a,d,t);
  return [{...e,points:[a,q]},{...e,points:[q,b]}];
}
export function corner(e:DraftGeometry,ref:DraftGeometry|undefined,p:Point,r:number,round:boolean):DraftGeometry[] {
  let a:Point,b:Point,o:Point,rest:Point[]=[];
  if(e.type==='rectangle'){
    const v=vertices(e).slice(0,4);
    o=v.reduce((x,y)=>distance(x,p)<distance(y,p)?x:y);
    const i=v.indexOf(o);
    a=v[(i+3)%4];b=v[(i+1)%4];rest=[v[(i+2)%4]];
  }else if(ref&&isLinear(e)&&isLinear(ref)) {
    const common=e.points.find(q=>ref.points.some(t=>distance(q,t)<1e-5));
    if(!common)throw Error('Нужны отрезки с общей вершиной');
    o=common;a=e.points.find(x=>x!==common)!;b=ref.points.find(x=>distance(x,o)>1e-5)!;
  }else throw Error('Укажите два отрезка или прямоугольник');
  const t=angle(o,a), sweep=Math.atan2(Math.sin(angle(o,b)-t),Math.cos(angle(o,b)-t));
  const half=Math.abs(sweep/2), gap=round?r/Math.tan(half):r;
  if(!(gap>1e-5)||half<1e-5||Math.PI/2-half<1e-5||gap>=Math.min(distance(o,a),distance(o,b)))
    throw Error('Проверьте величину и длины сторон');
  const x=polar(o,gap,t),y=polar(o,gap,t+sweep);
  const piece=(points:Point[],type:DraftGeometry['type']='line'):DraftGeometry=>({type,points,style:e.style,layer:e.layer});
  const center=polar(o,r/Math.sin(half),t+sweep/2);
  return [rest.length?piece([y,b,...rest,a,x],'polyline'):piece([a,x]),
    ...(!rest.length?[piece([y,b])]:[]),round?piece(sweep>0?[center,y,x]:[center,x,y],'arc'):piece([x,y])];
}
export function inspect(e:DraftEntity) {
  const [a,b,c]=e.points;
  let length=0, area=0;
  if(e.type==='circle'||e.type==='arc'){
    const r=distance(a,b);length=r*(c?(angle(a,c)-angle(a,b)+tau)%tau:tau);if(!c)area=Math.PI*r*r;
  }else if(e.type==='ellipse'){
    const x=Math.abs(a[0]-b[0]),y=Math.abs(a[1]-b[1]);
    length=Math.PI*(3*(x+y)-Math.sqrt((3*x+y)*(x+3*y)));area=Math.PI*x*y;
  }else{
    const v=vertices(e);
    for(let i=1;i<v.length;i++){
      const p=v[i-1],q=v[i];length+=distance(p,q);area+=(p[0]*q[1]-p[1]*q[0])/2;
    }
    if(!length)return 'Укажите кривую или контур';
    if(distance(v[0],v.at(-1)!)>1e-6)area=0;
  }
  return 'Длина '+(e.type==='ellipse'?'≈ ':'')+fmt(length)+' мм'+(area?' · Площадь '+fmt(Math.abs(area))+' мм²':'');
}
