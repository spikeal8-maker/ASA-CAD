import type {Item,Collection} from '../../contracts/objects';
import {validateObjects} from '../../contracts/objects';
import type {V3} from '../../contracts/spatial';
import {identity,minus} from '../../contracts/spatial';
import {remapWalls} from '../../contracts/WallLinks';
import {createCadId} from '../../contracts/ids';
import {regenerate,rigid} from '../vassalite/spatialItems';

export const patterns={
  'part.pattern.sample':'Массив по образцу',
  'part.pattern.points':'Массив по точкам',
  'part.pattern.table':'Массив по таблице',
} as const;
export type CopyId=keyof typeof patterns;

/** Offsets or absolute destinations, in mm. Keep semicolon-delimited
 * decimal commas distinct from comma-delimited CSV with decimal points. */
export function coordinates(text:string){
  const rows=text.trim().split(/\r?\n/).filter(s=>s.trim());
  if(!rows.length||rows.length>599)throw Error('Введите от 1 до 599 строк.');
  const result:V3[]=[];
  for(const [i,row] of rows.entries()){
    const s=row.trim();
    const tokens=s.split(s.includes(';')?';':s.includes('\t')?'\t':s.includes(' ')&&!/,\s/.test(s)?/\s+/:',');
    if(i===0&&tokens.map(t=>t.trim().toLowerCase()).join('')==='xyz')continue;
    const values=tokens.map(t=>Number(t.trim().replace(',','.')));
    if(tokens.length<2||tokens.length>3||tokens.some(t=>!t.trim())||
      values.some(n=>!Number.isFinite(n)||Math.abs(n)>100000))throw Error('Проверьте координаты в строке '+(i+1));
    result.push([values[0],values[1],values[2]??0]);
  }
  if(!result.length)throw Error('Добавьте координаты после заголовка.');
  return result;
}

export function patternCopies(items:Item[],source:Item,plan:V3[]|Collection,anchor:V3=[0,0,0]):Item[]{
  if(!items.includes(source))throw Error('Нет исходной фигуры.');
  if(!Array.isArray(plan)){
    if(!plan.pattern||source.id===plan.id||!items.includes(plan))throw Error('Укажите другой массив в качестве образца.');
    const pattern={...plan.pattern,stride:1};
    const group=regenerate({id:createCadId('object'),name:'По образцу · '+plan.name.slice(0,68),
      mode:'group',color:source.color,children:[source]},pattern);
    const next=items.map(item=>item===source?group:item);
    validateObjects(next);
    return next;
  }
  const keys=new Set<string>();
  const result=items.slice();
  const weight=(item:Item):number=>1+(item.children?.reduce((sum,c)=>sum+weight(c),0)??0);
  if(!plan.length||items.reduce((sum,c)=>sum+weight(c),0)+weight(source)*plan.length>600)
    throw Error('Для массива нужны координаты, всего допустимо до 600 элементов.');
  for(const [i,p] of plan.entries()){
    const shift=minus(p,anchor);
    const key=shift.map(v=>Math.round(v*1e7)).join(',');
    if(keys.has(key)||Math.hypot(...shift)<1e-7)throw Error('Уберите совпадающую точку '+(i+1)+'.');
    keys.add(key);
    const item=rigid(source,[0,0,0],identity,shift,true,0);
    item.name=source.name.slice(0,82)+' · '+(i+2);
    result.push(...remapWalls([source],[item]));
  }
  validateObjects(result);
  return result;
}
