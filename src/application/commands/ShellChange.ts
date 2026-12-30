import {shellLimit,shellMembers,shellTopology} from '../../contracts/construction/seam';
import type {Construction,ConstructionChange} from '../../contracts/construction';
import {objectsOf,type Block} from '../../contracts/objects';
import type {CadPartDocument} from '../../contracts/document';
import {objectsFeature} from './ObjectsFeature';
import {checkSize,shellSeed} from './LinkedShellBody';
import type {ShellGeometry} from '../../contracts/construction/bodyShell';

/** Existing independent STEP bodies keep their old semantics. New linked
 * bodies are generated in the kernel from the actual driving shell. */
export function addShellSolid(part:CadPartDocument,current:Construction,body:Block|undefined,geometry?:ShellGeometry){
  if(geometry)body=shellSeed(current.id,geometry);
  if(part.units!=='mm'||!current.shellMate||body?.shape?.kind!=='imported'||body.shape.cut||
    body.shape.source?.format!=='step'||body.hidden||body.locked)throw Error('Для тела нужна замкнутая оболочка и STEP');
  const all=part.constructions!,members=shellMembers(all,current);
  if(!shellTopology(members).closed)throw Error('Сначала закройте оболочку');
  if(body.shape.source.shell&&!geometry)throw Error('Проверьте источник тела');
  const objects=[...objectsOf(part)??[],body];
  const next=structuredClone(part);
  const result=objectsFeature(next,{id:'feature.objects',payload:{objects}});
  if(result.ok&&result.changed){
    next.constructions=all.map(s=>members.includes(s)?{...s,hidden:true}:s);
    checkSize(next);
    Object.assign(part,next);
  }
  return result;
}

/** Replace the selected links as one change, never mutating their original
 * face records. Old two-member links use exactly the same representation. */
export function sewChange(items:Construction[],change:Extract<ConstructionChange,{op:'sewSurface'}>){
  const {id,other,extra=[],join,peel=false}=change;
  const first=items.find(s=>s.id===id);
  if(!first||!Array.isArray(extra)||extra.length>shellLimit-2||typeof join!=='boolean'||typeof peel!=='boolean')
    throw Error('Проверьте параметры сшивки');
  const ids=[id,other,...extra],selected=new Set(ids);
  if(ids.length!==selected.size||selected.size>shellLimit)throw Error('Повторная грань оболочки');
  const existing=shellMembers(items,first);
  let link:Construction[],affected:Construction[];
  if(join){
    if(peel)throw Error('Нельзя одновременно сшить и расшить оболочку');
    link=ids.map(key=>{
      const face=items.find(i=>i.id===key);
      if(!face||face.hidden)throw Error('Выберите видимые поверхности');
      if(!shellMembers(items,face).every(s=>selected.has(s.id)))throw Error('Выберите всю оболочку');
      return face;
    });
    if(link.length===existing.length)throw Error('Грани уже сшиты');
    affected=link;
  }else{
    if(first.hidden||first.shellMate!==other||extra.length)throw Error('Состав оболочки изменился');
    affected=existing;
    link=peel&&existing.length>2?existing.slice(1):[];
  }
  for(const entry of affected){
    const i=link.indexOf(entry),item={...entry};
    if(i===-1)delete item.shellMate;
    else item.shellMate=link[(i+1)%link.length].id;
    items[items.indexOf(entry)]=item;
  }
  return link;
}
