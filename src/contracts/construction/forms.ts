import {add,count,cross,dot,mix,num,path,pt,sample,scale,sub,unit,type V,type Values,type Tools} from './geometry';
import {outline,strip,planarLoop} from './sheets';
import {sketchPlaneFrame} from '../sketchWorkplane';

function cap(rows:V[][]){
  const g=strip(rows.map(r=>[...r,r[0]]));
  g.faces!.push(rows[0].slice().reverse(),rows.at(-1)!);
  return g;
}
function convex(row:V[]){
  const {pts,n}=planarLoop(row);
  if(pts.some((p,i)=>{
    const dir=unit(sub(pts[(i+1)%pts.length],p));
    return pts.some(q=>dot(n,cross(dir,sub(q,p)))< -1e-8);
  }))throw Error('Для этой операции нужен выпуклый контур без самопересечений');
  return pts;
}
function form(f:Values){
  let rows=[0,1,2].map(i=>convex(f.list(i,3,16)));
  const n=planarLoop(rows[0]).n;
  if(rows.some((r,i)=>r.length!==rows[0].length||dot(planarLoop(r).n,n)<.999999||
    i>0&&dot(n,sub(r[0],rows[i-1][0]))<=1e-5))throw Error('Укажите три параллельных сечения с одинаковым обходом и количеством вершин');
  const times=count(f.n(3),0,2);
  // Chaikin subdivision in the closed and open directions; preserve ends.
  for(let i=0;i<times;i++){
    rows=rows.map(r=>r.flatMap((p,j)=>[.25,.75].map(t=>mix(p,r[(j+1)%r.length],t))));
    const middle=rows.slice(1).flatMap((b,j)=>[.25,.75].map(t=>b.map((p,k)=>mix(rows[j][k],p,t))));
    rows=[rows[0],...middle,rows.at(-1)!];
  }
  return cap(rows);
}

function bridge(f:Values){
  const a=f.v(0),b=f.v(1),axis=unit(sub(b,a)),{u,v}=sketchPlaneFrame(axis,a);
  const r=f.pos(2),s=f.pos(3),k=f.pos(4);
  if(k>2)throw Error('Коэффициент середины не выше 2');
  const rows=sample(8,t=>{
    const d=(r+(s-r)*t)*(1+(k-1)*4*t*(1-t));
    return sample(19,j=>{
      const w=j*19*Math.PI/10;
      return add(mix(a,b,t),add(scale(u,d*Math.cos(w)),scale(v,d*Math.sin(w))));
    });
  });
  return cap(rows);
}

// A connected lattice must have a single skin. Enumerate only exposed
// boundaries between cells; never emit intersecting bars or interior faces.
function lattice(f:Values,volume:boolean){
  const pos=f.v(0),h=f.pos(1),t=f.pos(2),height=f.pos(5);
  if(t>=h)throw Error('Толщина должна быть меньше шага');
  const size=[2*count(f.n(3),1,6)+1,2*count(f.n(4),1,6)+1,volume?2*count(height,1,6)+1:1];
  const occupied=(i:number[])=>i.every((a,k)=>a>=0&&a<size[k])&&i.filter(a=>a%2===0).length>=2;
  const at=(a:number)=>Math.floor(a/2)*h+a%2*t;
  const point=([x,y,z]:number[])=>add(pos,[at(x),at(y),volume?at(z):z*height]);
  const paths:V[][]=[],faces:V[][]=[];
  for(let x=0;x<size[0];x++)for(let y=0;y<size[1];y++)for(let z=0;z<size[2];z++){
    const index=[x,y,z];if(!occupied(index))continue;
    for(let k=0;k<3;k++)for(const d of [-1,1]){
      const other=index.slice();other[k]+=d;
      if(occupied(other))continue;
      const quad=[[0,0],[1,0],[1,1],[0,1]].map(([u,v])=>{
        const i=index.slice();if(d>0)i[k]++;
        i[(k+1)%3]+=u;i[(k+2)%3]+=v;return point(i);
      });
      if(d<0)quad.reverse();
      faces.push(quad);paths.push([...quad,quad[0]]);
    }
  }
  if(faces.length>4096)throw Error('Уменьшите число ячеек');
  return {paths,faces};
}
const grid=[pt('Начало'),num('Шаг, мм',10),num('Толщина перемычек, мм',1),num('Ячейки X',2),num('Ячейки Y',2)];
export const forms:Tools={
  form:{title:'Создать форму',native:'TSplineBaseFeatureCreationCommand',fields:[
    path('Нижняя клетка',outline),path('Средняя клетка','-26 -18 15; 26 -18 15; 26 18 15; -26 18 15'),
    path('Верхняя клетка','-10 -6 22; 10 -6 22; 10 6 22; -10 6 22'),num('Сглаживание, 0–2',2)],build:form},
  autoBridge:{title:'Автоматическое моделирование',native:'AutomatedModelingCommand',fields:[pt('Точка первой опоры'),
    pt('Точка второй опоры','25 10 15'),num('Радиус начала, мм',6),num('Радиус конца, мм',4),
    num('Коэффициент середины, до 2',.55)],build:bridge},
  lattice:{title:'Объёмная решётка',native:'VolFieldCreateLatticeCommand',fields:[...grid,num('Ячейки Z',2)],build:f=>lattice(f,true)},
  geoPattern:{title:'Геометрический узор',native:'FusionPatternGeometricCommand',fields:[...grid,num('Высота, мм',3)],build:f=>lattice(f,false)},
  board:{title:'Создать независимую плату',native:'PCBCreateCmd',fields:[pt('Угол платы'),num('Длина, мм',60),num('Ширина, мм',40),
    num('Толщина, мм',1.6)],build:f=>{
    const p=f.v(0),a=f.pos(1),b=f.pos(2);
    return cap([0,f.pos(3)].map(z=>[[0,0],[a,0],[a,b],[0,b]].map(([x,y])=>add(p,[x,y,z]))));
  }},
  deriveBoard:{title:'Производная плата',native:'PCBDeriveCmd',fields:[path('Контур из эскиза',outline),num('Толщина, мм',1.6)],build:f=>{
    const row=convex(f.list(0,3,64)),v=scale(planarLoop(row).n,f.pos(1));
    return cap([row,row.map(p=>add(p,v))]);
  }},
};
