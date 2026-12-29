import {readDxf} from '../kompas/drawing/dxf';
import {vertices} from '../../contracts/curveBase';
import {angle,distance,polar} from '../../contracts/drafting';
import {formats} from '../../contracts/construction/files';
import {sample,type V} from '../../contracts/construction/geometry';

function dxf(raw:string){
  const {doc,skipped}=readDxf(raw,'Компоновка');
  if(skipped.length)throw Error('Недоступны элементы DXF — '+skipped.join(', '));
  return doc.entities.map(item=>{
    const [a,b,c]=item.points;
    if(item.type==='arc'||item.type==='circle'){
      const r=distance(a,b),start=angle(a,b),turn=Math.PI*2;
      const span=item.type==='circle'?turn:(angle(a,c)-start+turn)%turn;
      return sample<V>(48,t=>[...polar(a,r,start+span*t),0]);
    }
    const v=vertices(item);
    if(!v.length)throw Error('Не поддерживается объект DXF — '+item.type);
    return v.map(([x,y]):V=>[x,y,0]);
  });
}
function obj(raw:string){
  const pts:V[]=[],faces:V[][]=[];
  for(const entry of raw.split(/\r?\n/)){
    const [kind,...args]=entry.split('#')[0].trim().split(/\s+/);
    if(kind==='v')pts.push([Number(args[0]),Number(args[1]),Number(args[2])]);
    if(kind==='f'){
      if(args.length<3||args.length>128)throw Error('Проверьте число вершин грани OBJ');
      faces.push(args.map(s=>{
        const i=Number(s.split('/')[0]);
        const p=pts[i<0?pts.length+i:i-1];if(!p)throw Error('Недопустимый индекс вершины');
        return p;
      }));
    }
    if(faces.length>300)throw Error('До 300 граней в компоновочной поверхности');
  }
  return faces;
}
const number=(s:string)=>{if(!s.trim()||!Number.isFinite(+s))throw Error('Проверьте координаты SVG');return +s;};
function transform(s:string){
  const t=new DOMMatrix();
  const rem=s.replace(/(translate|rotate|scale|matrix)\s*\(([^)]*)\)/g,(_,op,raw)=>{
    const a=raw.trim().split(/[ ,]+/).map(number);
    if(op==='translate'&&a.length<=2)t.translateSelf(a[0],a[1]??0);
    else if(op==='scale'&&a.length<=2)t.scaleSelf(a[0],a[1]??a[0]);
    else if(op==='rotate'&&(a.length===1||a.length===3)){
      const [,x=0,y=0]=a;
      t.translateSelf(x,y).rotateSelf(a[0]).translateSelf(-x,-y);
    }else if(op==='matrix'&&a.length===6)t.multiplySelf(new DOMMatrix(a));
    else throw Error('Проверьте преобразование SVG');
    return '';
  });
  if(rem.trim())throw Error('Неизвестное преобразование SVG');
  return t;
}
/** Read coordinates only. Do not mount nodes or load linked content. */
function svg(raw:string){
  if(/<!DOCTYPE|<!ENTITY/i.test(raw))throw Error('Внешние описания SVG не поддерживаются');
  const root=new DOMParser().parseFromString(raw,'application/xml').documentElement;
  if(root.localName!=='svg')throw Error('Проверьте SVG');
  const result:V[][]=[];
  const base=(root.getAttribute('viewBox')??'').trim();
  const [x,y,w,h]=base?base.split(/[ ,]+/).map(number):[0,0,0,0];
  const mm=(s:string|null,size:number)=>{
    if(!s||!size)return 25.4/96;
    const m=/^([\d.]+)(mm|cm|in|px)?$/.exec(s.trim());
    if(!m)throw Error('Используйте мм, см, дюймы или пиксели');
    return number(m[1])*({mm:1,cm:10,in:25.4,px:25.4/96}[m[2]||'px']??1)/size;
  };
  const sx=mm(root.getAttribute('width'),w),sy=root.hasAttribute('height')?mm(root.getAttribute('height'),h):sx;
  function walk(node:Element,base:DOMMatrix,depth:number){
    const tag=node.localName;
    if(depth>32||result.length>300)throw Error('Слишком сложная структура SVG');
    if(['defs','metadata','desc','title'].includes(tag))return;
    if(node.hasAttribute('style')&&/transform|display/.test(node.getAttribute('style')!))throw Error('Разверните стили SVG в геометрию');
    const m=base.multiply(transform(node.getAttribute('transform')??''));
    const point=(x:number,y:number):V=>{
      const q=m.transformPoint({x,y});return [q.x,-q.y,0];
    };
    const n=(key:string)=>number(node.getAttribute(key)??'0');
    if(tag==='g'||tag==='svg'){for(const child of Array.from(node.children))walk(child,m,depth+1);return;}
    if(tag==='line')result.push([point(n('x1'),n('y1')),point(n('x2'),n('y2'))]);
    else if(tag==='rect'){
      const x=n('x'),y=n('y'),w=n('width'),h=n('height');
      if(n('rx')||n('ry'))throw Error('Преобразуйте скруглённый прямоугольник в контур');
      result.push([point(x,y),point(x+w,y),point(x+w,y+h),point(x,y+h),point(x,y)]);
    }else if(tag==='circle'||tag==='ellipse'){
      const rx=n('r')||n('rx'),ry=n('r')||n('ry');
      result.push(sample(48,t=>point(n('cx')+rx*Math.cos(t*2*Math.PI),n('cy')+ry*Math.sin(t*2*Math.PI))));
    }else if(tag==='polyline'||tag==='polygon'){
      const coords=(node.getAttribute('points')??'').trim().split(/[ ,\n]+/).map(number);
      if(coords.length%2)throw Error('Непарные координаты SVG');
      const pts=Array.from({length:coords.length/2},(_,i)=>point(coords[2*i],coords[2*i+1]));
      if(tag==='polygon')pts.push(pts[0]);result.push(pts);
    }else if(tag==='path'){
      const d=node.getAttribute('d')??'';
      if((d.match(/[Mm]/g)??[]).length!==1)throw Error('Разделите составной путь SVG');
      const p=document.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('d',d);
      const len=p.getTotalLength();if(!(len>0))throw Error('Пустой путь SVG');
      result.push(sample(64,t=>{const a=p.getPointAtLength(t*len);return point(a.x,a.y);}));
    }else throw Error('Преобразуйте элемент SVG в контур — '+tag);
  }
  walk(root,new DOMMatrix().scaleSelf(sx,sy).translateSelf(-x,-y),0);
  return result;
}
export async function readLines(tool:string,file:File){
  const ext=file.name.toLowerCase().split('.').at(-1);
  if(!ext||!formats[tool].split(',').includes('.'+ext)||file.size>512*1024)throw Error('Проверьте формат и размер файла (до 512 КБ)');
  const data=await file.text();
  const paths=ext==='dxf'?dxf(data):ext==='obj'?obj(data):svg(data);
  const raw=JSON.stringify(paths,(_,n)=>typeof n==='number'?+n.toFixed(7):n);
  if(!paths.length||raw.length>65536)throw Error('Нет контуров или превышен лимит точек в компоновке');
  return raw;
}
