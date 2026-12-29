import type {Collection,Item} from '../../contracts/objects';
import {asymmetric} from '../../contracts/primitive';
import {identity,times,type Basis,type V3} from '../../contracts/spatial';
import {remapWalls} from '../../contracts/WallLinks';
import {fresh,reshape} from '../vassalite/arrange';
import {regenerate,rigid} from '../vassalite/spatialItems';
import {reflectedLayout} from '../../contracts/patternGuide';

export const objectTools={
  AlignCmd:'align',FusionMoveCommand:'move',ModifyScale:'scale',MirrorCommand:'mirror',PatternRectangular:'grid',PatternCircular:'ring',
} as const;
export type ObjectTool=keyof typeof objectTools;
export const isObjectTool=(id:string):id is ObjectTool=>Object.hasOwn(objectTools,id);
export const defaults={
  axis:0,other:1,count:3,rows:1,gap:40,rowGap:40,offset:0,
  x:0,y:0,z:0,angle:180,partial:false,extent:false,copy:false,factor:1,
};
export type Options=typeof defaults;

export function invalid(tool:ObjectTool,v:Options){
  const mode=objectTools[tool];
  if(!Object.values(v).every(n=>typeof n!=='number'||Number.isFinite(n)&&Math.abs(n)<=100000))
    return 'Проверьте введённые числа';
  if(mode==='move'&&!v.copy&&!v.x&&!v.y&&!v.z)return 'Укажите смещение или включите копирование';
  if(mode==='scale'&&(v.factor<=0||v.factor===1))return 'Укажите положительный коэффициент, отличный от 1';
  if(mode==='ring'&&v.partial&&(!v.angle||Math.abs(v.angle)>=360))
    return 'Укажите ненулевой угол меньше 360° по модулю';
  if(mode==='ring'||mode==='grid'){
    if(![v.count,v.rows].every(n=>Number.isInteger(n)&&n>=1&&n<=64)||v.count*v.rows<2)
      return 'От 1 до 64 экземпляров по оси. Всего не менее двух.';
    if(mode==='grid'){
      if(v.count>1&&v.rows>1&&v.axis===v.other)return 'Выберите разные оси';
      if(v.count>1&&!v.gap||v.rows>1&&!v.rowGap)return 'Расстояние между экземплярами не может быть нулевым';
    }
  }
  return null;
}

function reflect(item:Item,axis:number,distance:number):Item{
  const vector=(v:V3)=>v.map((n,i)=>i===axis?-n:n) as V3;
  const point=(v:V3)=>{const q=vector(v);q[axis]+=2*distance;return q;};
  if(item.children){
    const p=item.pattern;
    const pattern=!p?undefined:p.kind==='linear'?{...p,step:vector(p.step)}:
      p.kind==='positions'?reflectedLayout(p,vector):
      {...p,origin:point(p.origin),axis:times(vector(p.axis),-1)};
    return {...item,pattern,children:item.children.map(c=>reflect(c,axis,distance))};
  }
  const p=item.shape;
  const [x,y,z]=point([p.x,p.y,item.z]);
  // Reflect in world space, then compensate for the local X reflection to
  // keep the stored basis right-handed. Asymmetric profiles carry the flip.
  const basis=(p.basis??identity).map((v,i)=>times(vector(v),i===0?-1:1)) as Basis;
  const deform=p.deform?.map((v,i)=>v.map((n,j)=>(i===0)!==(j===0)?-n:n) as V3) as Basis|undefined;
  const wrapLink=p.wrapLink&&{...p.wrapLink,azimuth:Math.PI-p.wrapLink.azimuth};
  return {...item,z,shape:{...p,x,y,basis,deform,wrapLink,angle:-p.angle,
    ...(asymmetric(p.kind)?{flip:!p.flip}:{})}};
}

function group(children:Item[],name:string):Collection{
  return {id:fresh(),name,mode:'group',color:children[0].color,children};
}
function row(seeds:Item[],count:number,axis:number,spacing:number,extent:boolean){
  if(count===1)return seeds;
  const step=times(identity[axis],extent?spacing/(count-1):spacing);
  return [regenerate(group(seeds,'Массив × '+count),{kind:'linear',count,stride:seeds.length,step})];
}

export function transform(items:Item[],ids:ReadonlySet<string>,tool:ObjectTool,v:Options):Item[]{
  const selected=items.filter(item=>ids.has(item.id));
  if(!selected.length)throw Error('Выберите исходные тела');
  const mode=objectTools[tool],delta:V3=[v.x,v.y,v.z];
  if(mode==='align')throw Error('Выберите точки или грани для выравнивания');
  if(mode==='scale'){
    const center={x:v.x,y:v.y,z:v.z};
    return items.map(item=>ids.has(item.id)?reshape(item,center,v.factor):item);
  }
  if(mode==='move'&&!v.copy)
    return items.map(item=>ids.has(item.id)?rigid(item,[0,0,0],identity,delta,false,0):item);
  if(mode==='move'||mode==='mirror'){
    const copies=selected.map(item=>{
      const copy=rigid(item,[0,0,0],identity,mode==='move'?delta:[0,0,0],true,0);
      copy.name=item.name.slice(0,76)+(mode==='move'?' · копия':' · отражение');
      return mode==='move'?copy:reflect(copy,v.axis,v.offset);
    });
    return [...items,...remapWalls(selected,copies)];
  }
  const rest=items.filter(item=>!ids.has(item.id));
  if(mode==='ring'){
    const ring=regenerate(group(selected,'По кругу × '+v.count),{
      kind:'circular',count:v.count,stride:selected.length,origin:delta,axis:identity[v.axis],
      angle:v.partial?v.angle/(v.count-1):360/v.count,even:!v.partial,
    });
    return [...rest,ring];
  }
  // Nest the first linked row in the second pattern so original ASA 3D
  // editing and regeneration continue to work in both directions.
  const first=row(selected,v.count,v.axis,v.gap,v.extent);
  return [...rest,...row(first,v.rows,v.other,v.rowGap,v.extent)];
}
