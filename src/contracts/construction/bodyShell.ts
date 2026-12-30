import type {CadPartDocument} from '../document';
import type {CadStableReferenceId} from '../ids';
import {excludedOf,objectsOf,type Item} from '../objects';
import type {CadRenderBounds} from '../render';
import type {Construction} from './index';
import {shellMembers,shellTopology} from './seam';

export type ShellGeometry={bounds:CadRenderBounds;text:string};
export type ShellOrigin={id:CadStableReferenceId;bounds:CadRenderBounds};

export function bodyShells(part:CadPartDocument){
  const list:ShellOrigin[]=[];
  function walk(items:Item[],level=0){
    if(level>12||!Array.isArray(items)||items.length>600)throw Error('Недопустимый состав группы');
    for(const c of items){
      if(c?.children)walk(c.children,level+1);
      else if(c?.shape?.source?.format==='step'&&c.shape.source.shell!==undefined)list.push(c.shape.source.shell);
    }
  }
  walk(objectsOf(part)??[]);walk(excludedOf(part));
  return list;
}
export function linkedShell(part:CadPartDocument,items:Construction[]){
  const ids=new Set(items.map(item=>item.id));
  return bodyShells(part).some(ref=>ids.has(ref.id));
}

/** The STEP snapshot is sufficient for display, but its driving shell must
 * still be complete. Older independent imports contain no shell field. */
export function validateBodyShells(part:CadPartDocument){
  const all=part.constructions??[];
  const valid=new Set<string>();
  for(const ref of bodyShells(part)){
    if(!ref||!ref.bounds)throw Error('Повреждена ссылка на исходную оболочку');
    const b=ref.bounds,extents=[b.maxX-b.minX,b.maxY-b.minY,b.maxZ-b.minZ];
    if(![b.minX,b.minY,b.minZ,b.maxX,b.maxY,b.maxZ].every(Number.isFinite)||
      extents.some(x=>x<.01||x>100000))throw Error('Некорректные габариты исходной оболочки');
    if(valid.has(ref.id))continue;
    const c=all.find(s=>s.id===ref.id);
    if(!c?.shellMate)throw Error('Сначала отвяжите тело от оболочки');
    const group=shellMembers(all,c);
    if(!shellTopology(group).closed)throw Error('Оболочка управляет телом. Сначала разорвите связь.');
    for(const s of group)valid.add(s.id);
  }
}
