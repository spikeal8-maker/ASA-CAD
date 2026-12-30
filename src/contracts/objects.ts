import {wallLinks} from './WallLinks';
import {maxFaces,maxStepBytes} from './importedBody';
import { checkPattern, type Pattern } from './spatial';
import {followPatterns} from './patternInstances';
import type { CadPartDocument } from './document';
import { checkPrimitive, type Primitive, type XY } from './primitive';

export type Join = 'group' | 'union' | 'common';
interface Properties {
  /** Construction parameters are retained alongside the evaluated source. */
  construction?:{tool:string;values:string[]};
  id:string;
  name:string;
  note?:string;
  color:string;
  hidden?:boolean;
  locked?:boolean;
  transparent?:boolean;
  /** Retain the material's alpha when temporarily switching to opaque. */
  opacity?:number;
}
export type Block = Properties & {shape:Primitive; z:number; planeSupport?:string; children?:never};
export type ComponentSource={documentId:string;derived:boolean;anchor?:string};
export type Collection = Properties & {children:Item[]; mode:Join; pattern?:Pattern; direct?:true; component?:ComponentSource; shape?:never};
export type Item = Block | Collection;

export function objectsOf(doc:CadPartDocument):Item[] | undefined {
  const feature=doc.features.find(f=>f.type==='objects');
  if(feature?.type==='objects') return feature.parameters.objects as Item[];
}

/** Reversibly removed sources are outside the evaluated object list.
 * The active and excluded trees must fit one document budget together. */
export function excludedOf(doc:Readonly<CadPartDocument>):Item[] {
  const first=doc.features.find(f=>f.type==='objects');
  return first?.type==='objects'?(first.parameters.excluded as Item[]|undefined)??[]:[];
}

export function validateExcluded(active:Item[],excluded:Item[]){
  if(!Array.isArray(excluded))throw Error('Проверьте список исключённых тел');
  if(!excluded.length)return;
  if(!active.length)throw Error('Оставьте исходное тело или сначала восстановите исключённые объекты');
  validateObjects(excluded);
  validateObjects([...active,...excluded]);
}

/** Source trees are immutable JSON records. Skip unchanged branches without
 * serializing embedded STEP strings or complete STL meshes on every drag. */
export function sameObjectData(a:unknown,b:unknown):boolean{
  if(a===b)return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;
  if(Array.isArray(a))return Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>sameObjectData(v,b[i]));
  if(Array.isArray(b))return false;
  const keys=Object.keys(a);
  return keys.length===Object.keys(b).length&&keys.every(k=>Object.prototype.hasOwnProperty.call(b,k)&&
    sameObjectData((a as Record<string,unknown>)[k],(b as Record<string,unknown>)[k]));
}

export function validateObjects(items:Item[],previous?:Item[]) {
  const ids=new Set<string>();
  let facets=0,stepBytes=0;
  function walk(nodes:Item[],level:number) {
    if(!Array.isArray(nodes)||!nodes.length||nodes.length>600||level>12)throw Error('Недопустимый состав группы');
    for(const item of nodes){
      if(typeof item.id!=='string'||!item.id||item.id.length>120||ids.has(item.id)||ids.size>=600 ||
        typeof item.name!=='string'||!item.name.trim()||item.name.length>96||
        (item.note!==undefined&&(typeof item.note!=='string'||item.note.length>500))||typeof item.color!=='string'||!/^#[\da-f]{6}$/i.test(item.color)||
        (item.opacity!==undefined&&(!Number.isFinite(item.opacity)||item.opacity<=0||item.opacity>1))||
        [item.locked,item.hidden,item.transparent].some(v=>v!==undefined&&typeof v!=='boolean'))
        throw Error('Проверьте имена, цвета и количество объектов (до 600)');
      if(!item.children&&item.planeSupport!==undefined&&(typeof item.planeSupport!=='string'||item.planeSupport.length>256))
        throw Error('Проверьте опору рабочей плоскости');
      const recipe=item.construction;
      if(recipe!==undefined&&(!recipe||typeof recipe.tool!=='string'||recipe.tool.length>64||
        !Array.isArray(recipe.values)||recipe.values.length>32||
        recipe.values.some(s=>typeof s!=='string'||s.length>8192)||recipe.values.join('').length>24000))
        throw Error('Проверьте параметры исходной операции');
      ids.add(item.id);
      if(item.children!==undefined){
        if(item.direct!==undefined&&item.direct!==true)throw Error('Проверьте тип базового элемента');
        if(item.component!==undefined){
          const c=item.component;
          if(!c||typeof c.documentId!=='string'||!c.documentId||typeof c.derived!=='boolean'||
            c.anchor!==undefined&&(typeof c.anchor!=='string'||!c.anchor))throw Error('Проверьте источник компонента');
        }
        if(!['group','union','common'].includes(item.mode)||item.shape!==undefined)
          throw Error('Неизвестная операция с группой');
        walk(item.children,level+1);
        if(item.pattern!==undefined){
          if(item.mode!=='group')throw Error('Массив должен быть группой');
          checkPattern(item.pattern,item.children.length);
          if(level&&item.pattern.templateId)throw Error('Перед группировкой разорвите связь массива с образцом');
          if(level&&item.pattern.kind==='positions'&&(item.pattern.guide||item.pattern.route))
            throw Error('Перед группировкой отвяжите траекторию массива');
        }
        if(item.mode!=='group' && !item.children.some(c=>c.children||!c.shape.cut))
          throw Error('Для операции нужно тело');
      } else {
        checkPrimitive(item.shape,true);
        const source=item.shape.source;
        if(source?.format==='step')stepBytes+=new TextEncoder().encode(source.text).length;
        else if(source)facets+=source.indices.length/3;
        if(facets>maxFaces||stepBytes>2*maxStepBytes)
          throw Error(`На одну деталь доступно до ${maxFaces} треугольников STL и OBJ и до ${2*maxStepBytes/1048576} МиБ исходников STEP`);
        if(!Number.isFinite(item.z)||Math.abs(item.z)>100000) throw Error('Проверьте высоту над плоскостью');
      }
    }
  }
  walk(items,0);
  followPatterns(items);
  wallLinks(items,previous);
}

export function elevation(p:Primitive):XY[] {
  const a=p.width/2,h=p.height;
  if(p.kind==='roundRoof'){
    const segments=p.segments??32;
    return Array.from({length:segments+1},(_,i)=>[a*Math.cos(Math.PI*i/segments),h*Math.sin(Math.PI*i/segments)]);
  }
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
