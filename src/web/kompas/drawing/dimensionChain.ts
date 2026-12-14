import {distance,polar,validateGeometry,type Point,type DraftGeometry as G,type DraftEntity} from '../../../contracts/drafting';
import {add,translated} from './geometry';
import {corner,transform,defaultOptions} from './operations';

export type Leg={polar:boolean;u:number;v:number;radius:number};
export function dimensionChain(origin:Point,offset:Point,legs:Leg[],style:G['style'],layer?:string){
  const first=add(origin,offset);
  let end=first;
  const shapes:G[]=[];
  for(const {polar:byAngle,u,v,radius} of legs){
    if(![u,v,radius].every(Number.isFinite)||radius<0||byAngle&&u<=0)throw Error('Проверьте длину и радиус');
    const next=byAngle?polar(end,u,v*Math.PI/180):add(end,[u,v]);
    const line:G={type:'line',style,layer,points:[end,next]};
    validateGeometry(line);
    if(radius){
      const before=shapes.pop();
      if(!before)throw Error('Для скругления нужна предыдущая сторона');
      const [left,right,arc]=corner(before,line,end,radius,true);
      shapes.push(left,arc,right);
    }else shapes.push(line);
    end=next;
  }
  if(shapes.length>500)throw Error('Разбейте контур на части до 500 объектов');
  return {first,end,shapes};
}

export function gridCopies(source:DraftEntity[],opts:typeof defaultOptions,intervals:string){
  if(!source.length)throw Error('Выберите исходные объекты');
  if(source.length*(opts.nx*opts.ny-1)>500)throw Error('В массиве допустимо до 500 новых объектов');
  const gaps=intervals.trim()?intervals.split(';').map(x=>Number(x.trim().replace(',','.'))):[];
  if(gaps.length&&(gaps.length!==opts.nx-1||gaps.some(n=>!Number.isFinite(n)||!n||Math.sign(n)!==Math.sign(gaps[0]))))
    throw Error('Укажите по одному ненулевому шагу одного знака между соседними столбцами');
  const shifts=[0];
  for(const gap of gaps)shifts.push(shifts.at(-1)!+gap);
  const copySources=source.map(e=>e.id);
  const add=source.flatMap(e=>{
    if(e.source&&!copySources.includes(e.source)||e.links?.some(ref=>ref&&!copySources.includes(ref.id)))
      throw Error('Добавьте измеряемый объект в группу массива');
    const free={...e,links:undefined};
    const copies=transform(free,'array',gaps.length?{...opts,x:1}:opts);
    return copies.map((copy,i)=>{
      const moved=gaps.length?translated(free,[shifts[(i+1)%opts.nx],Math.floor((i+1)/opts.nx)*opts.y]):copy;
      return {...moved,links:e.links};
    });
  });
  return {add,copySources};
}