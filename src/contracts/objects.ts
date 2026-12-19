import {wallLinks} from './WallLinks';
import { checkPattern, type Pattern } from './spatial';
import type { CadPartDocument } from './document';
import { checkPrimitive, type Primitive, type XY } from './primitive';

export type Join = 'group' | 'union' | 'common';
interface Properties {
  id:string;
  name:string;
  note?:string;
  color:string;
  hidden?:boolean;
  locked?:boolean;
  transparent?:boolean;
}
export type Block = Properties & {shape:Primitive; z:number; children?:never};
export type Collection = Properties & {children:Item[]; mode:Join; pattern?:Pattern; shape?:never};
export type Item = Block | Collection;

export function objectsOf(doc:CadPartDocument):Item[] | undefined {
  const feature=doc.features[0];
  if(feature?.type==='objects') return feature.parameters.objects as Item[];
}

export function validateObjects(items:Item[],previous?:Item[]) {
  const ids=new Set<string>();
  function walk(nodes:Item[],level:number) {
    if(!Array.isArray(nodes)||!nodes.length||nodes.length>600||level>12)throw Error('Недопустимый состав группы');
    for(const item of nodes){
      if(typeof item.id!=='string'||!item.id||item.id.length>120||ids.has(item.id)||ids.size>=600 ||
        typeof item.name!=='string'||!item.name.trim()||item.name.length>96||
        (item.note!==undefined&&(typeof item.note!=='string'||item.note.length>500))||typeof item.color!=='string'||!/^#[\da-f]{6}$/i.test(item.color)||
        [item.locked,item.hidden,item.transparent].some(v=>v!==undefined&&typeof v!=='boolean'))
        throw Error('Проверьте имена, цвета и количество объектов (до 600)');
      ids.add(item.id);
      if(item.children!==undefined){
        if(!['group','union','common'].includes(item.mode)||item.shape!==undefined)
          throw Error('Неизвестная операция с группой');
        walk(item.children,level+1);
        if(item.pattern!==undefined){
          if(item.mode!=='group')throw Error('Массив должен быть группой');
          checkPattern(item.pattern,item.children.length);
        }
        if(item.mode!=='group' && !item.children.some(c=>c.children||!c.shape.cut))
          throw Error('Для операции нужно тело');
      } else {
        checkPrimitive(item.shape,true);
        if(!Number.isFinite(item.z)||Math.abs(item.z)>100000) throw Error('Проверьте высоту над плоскостью');
      }
    }
  }
  walk(items,0);
  wallLinks(items,previous);
}

export function elevation(p:Primitive):XY[] {
  const a=p.width/2,h=p.height;
  if(p.kind==='roundRoof')return Array.from({length:33},(_,i)=>[a*Math.cos(Math.PI*i/32),h*Math.sin(Math.PI*i/32)]);
  if(p.kind==='quarter'){
    const start=p.flip?a:-a;
    return [[start,0],...Array.from({length:25},(_,i):XY=>[start*(1-2*Math.cos(Math.PI*i/48)),h*Math.sin(Math.PI*i/48)])];
  }
  if(p.kind==='trapezoid')return [[-a,0],[a,0],[a*.54,h],[-a*.54,h]];
  if(p.kind==='roof')return [[-a,0],[a,0],[0,h]];
  if(p.kind==='wedge')return [[-a,0],[a,0],[p.flip?a:-a,h]];
  if(p.kind==='parapet'){
    const step=p.width/(2*p.wall-1);
    const path:XY[]=[[-a,0],[a,0],[a,h]];
    for(let i=1;i<2*p.wall-1;i++){
      const x=a-i*step;
      path.push([x,i%2?h:h*.72],[x,i%2?h*.72:h]);
    }
    return [...path,[-a,h]];
  }
  if(p.kind==='lancet') return [[-a,0],[a,0],[a,h*.64],[a*.74,h*.84],[0,h],[-a*.74,h*.84],[-a,h*.64]];
  const rise=p.archRatio?h*p.archRatio:a;
  const arc:XY[]=Array.from({length:33},(_,i)=>[a*Math.cos(i*Math.PI/32),h-rise+rise*Math.sin(i*Math.PI/32)]);
  return h===rise ? arc : [[-a,0],[a,0],...arc];
}
