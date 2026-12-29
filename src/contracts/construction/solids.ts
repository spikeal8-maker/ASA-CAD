import {add,cross,dir,dot,length,num,path,pt,rotate,sample,scale,sub,unit,type V,type Geometry,type Tools,type Values} from './geometry';
import {boundary} from './boundary';
import {forms} from './forms';
import {hardware} from './hardware';
import {metal} from './metal';
import {outline,upper,planarLoop,strip} from './sheets';
import {checkSource,facetBounds,shells,type FacetSource} from '../importedBody';

/** Closed sections are joined vertex to vertex. Restrict planar end caps to
 * convex polygons so a failed triangulation never silently fills a recess. */
function cap(line:V[]){
  const {pts,n}=planarLoop(line);
  for(let i=0;i<pts.length;i++){
    const a=pts[i],b=pts[(i+1)%pts.length],d=unit(sub(b,a));
    if(pts.some((v,j)=>j!==i&&j!==(i+1)%pts.length&&dot(n,cross(d,sub(v,a)))<1e-8))
      throw Error('Для торца нужен выпуклый контур без повторов и прямых углов 180°');
  }
  return pts;
}
function loft(rows:V[][]):Geometry{
  const a=cap(rows[0]),b=cap(rows.at(-1)!);
  const closed=rows.map(row=>{
    const v=planarLoop(row).pts;
    if(v.length!==a.length)throw Error('Число вершин в сечениях должно совпадать');
    return [...v,v[0]];
  });
  const result=strip(closed);
  result.faces!.push([...a].reverse(),b);
  return result;
}
function extrusion(loop:V[],v:V):Geometry{
  const {n,pts}=planarLoop(loop);
  if(Math.abs(dot(v,n))<1e-8)throw Error('Задайте направление вне плоскости контура');
  return loft([pts,pts.map(p=>add(p,v))]);
}
const sweepFields=[path('Профиль, выпуклый',outline),path('Траектория переноса','0 0 0; 0 0 12; 6 0 25')];
function sweep(f:Values){
  const profile=f.list(0,3),track=f.list(1,2,64);
  const {n}=planarLoop(profile);
  const step=dot(n,sub(track[1],track[0]));
  if(track.slice(1).some((v,i)=>dot(n,sub(v,track[i]))*step<1e-9))
    throw Error('Траектория должна продвигаться в одну сторону поперёк профиля');
  return loft(track.map(t=>profile.map(p=>add(p,sub(t,track[0])))));
}
const sections=[path('Первый контур',outline),path('Второй контур',upper)];
function twoSections(f:Values){
  const a=f.list(0,3),b=f.list(1,3);
  const na=planarLoop(a).n,nb=planarLoop(b).n;
  if(dot(na,nb)<.00001)throw Error('Укажите контуры с одинаковым обходом');
  return loft([a,b]);
}
function ring(p:V,r:number,z:number){
  return sample<V>(32,t=>add(p,[r*Math.cos(2*Math.PI*t),r*Math.sin(2*Math.PI*t),z]));
}
function tube(f:Values){
  const p=f.v(0),r=f.pos(1)/2,d=f.pos(2)/2,h=f.pos(3);
  if(d>=r)throw Error('Внутренний диаметр должен быть меньше наружного');
  return strip([ring(p,r,0),ring(p,r,h),ring(p,d,h),ring(p,d,0),ring(p,r,0)]);
}
const ringFields=[pt('Центр основания'),num('Наружный диаметр, мм',20),num('Внутренний диаметр, мм',14),num('Высота, мм',10)];
export const solids:Tools={
  ...metal,...hardware,...forms,...boundary,
  loft:{title:'Элемент по сечениям',native:'SolidLoft',fields:sections,build:twoSections},
  cutLoft:{title:'Вырезать по сечениям',fields:sections,build:twoSections},
  sweep:{title:'Элемент по траектории',native:'Sweep',fields:sweepFields,build:sweep},
  cutSweep:{title:'Вырезать по траектории',fields:sweepFields,build:sweep},
  thicken:{title:'Придать толщину',native:'FusionSurfaceThickenCommand',
    fields:[path('Плоская граница',outline),num('Толщина со знаком, мм',3)],build:f=>{
      const a=f.list(0,3);
      return extrusion(a,scale(planarLoop(a).n,f.n(1)));
    }},
  box4:{title:'Параллелепипед по точке и трем точкам',fields:[pt('Начало'),pt('Конец X','30 0 0'),pt('Конец Y','0 20 0'),pt('Конец Z','0 0 10')],build:f=>{
    const p=f.v(0),x=f.v(1),y=f.v(2);
    return extrusion([p,x,add(x,sub(y,p)),y],sub(f.v(3),p));
  }},
  rib:{title:'Ребро жесткости',native:'FusionRibCommand',fields:[path('Контур ребра','0 0 0; 30 0 0; 0 0 25'),num('Толщина, мм',3)],build:f=>{
    const {pts,n}=planarLoop(f.list(0,3));
    const d=scale(n,f.pos(1));return extrusion(pts.map(p=>sub(p,scale(d,.5))),d);
  }},
  wall:{title:'Стенка',native:'FusionWebCommand',fields:[pt('Начало'),pt('Конец','30 0 0'),num('Толщина, мм',2),num('Высота, мм',12),dir('Направление высоты')],build:f=>{
    const [p,q]=[f.v(0),f.v(1)],n=unit(f.v(4)),d=scale(unit(cross(n,sub(q,p))),f.pos(2)/2);
    return extrusion([sub(p,d),sub(q,d),add(q,d),add(p,d)],scale(n,f.pos(3)));
  }},
  boss:{title:'Бобышка',native:'FusionBossCommand',fields:ringFields,build:tube},
  lip:{title:'Кольцевой буртик',native:'FusionLipCommand',fields:[...ringFields.slice(0,3),num('Высота, мм',2)],build:tube},
  rest:{title:'Опора',native:'FusionRestCommand',fields:[pt('Центр'),num('Диаметр основания, мм',22),num('Диаметр площадки, мм',16),num('Высота, мм',8)],build:f=>
    loft([ring(f.v(0),f.pos(1)/2,0),ring(f.v(0),f.pos(2)/2,f.pos(3))])},
  coil:{title:'Спираль с круглым сечением',native:'PrimitiveCoil',
    fields:[pt('Начало оси'),num('Радиус спирали, мм',10),num('Шаг, мм',6),num('Число витков',2),num('Диаметр проволоки, мм',2)],build:f=>{
      const p=f.v(0),r=f.pos(1),h=f.pos(2),n=f.pos(3),d=f.pos(4);
      if(d>=h||d>=2*r||n>4)throw Error('До 4 витков. Диаметр меньше шага и диаметра спирали');
      return loft(sample<V[]>(Math.ceil(n*20),t=>{
        const a=t*n*2*Math.PI,v:V=[Math.cos(a),Math.sin(a),0];
        const c=add(add(p,scale(v,r)),[0,0,t*n*h]),normal:V=[-v[1]*r,v[0]*r,h/(2*Math.PI)];
        return sample(10,q=>add(c,scale(rotate(v,normal,q*2*Math.PI),d/2)));
      }));
    }},
};

/** Reuse the validated, manifold, editable ASA mesh body path. */
export function solidSource(g:Geometry){
  const source:FacetSource={format:'obj',vertices:[],indices:[]},ids=new Map<string,number>();
  const index=(p:V)=>{
    const key=p.map(v=>Math.round(v*1e8)).join(',');
    if(!ids.has(key)){ids.set(key,ids.size);source.vertices.push(...p);}
    return ids.get(key)!;
  };
  for(const face of g.faces??[]){
    for(let i=2;i<face.length;i++)source.indices.push(index(face[0]),index(face[i-1]),index(face[i]));
  }
  if(shells(source)[0]?.volume<0)source.indices.reverse();
  checkSource(source);
  const b=facetBounds(source.vertices);
  return {z:b.minZ,shape:{kind:'imported' as const,source,width:b.maxX-b.minX,length:b.maxY-b.minY,
    height:b.maxZ-b.minZ,x:(b.minX+b.maxX)/2,y:(b.minY+b.maxY)/2,wall:1,angle:0,cut:false}};
}
