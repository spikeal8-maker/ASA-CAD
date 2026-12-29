import type {CadPartDocument} from './document';
import {objectsOf,excludedOf,type Item} from './objects';
import {curves} from './construction/curves';
import {routeOffsets,type PathEdit} from './patternRoute';
import type {Span} from './patternMetric';

export function routesOf(objects:Item[]|undefined){
  return objects?.flatMap(c=>c?.children&&c.pattern?.kind==='positions'&&c.pattern.route?[c.pattern.route]:[])??[];
}

/** A driving path must be upstream of feature.objects. In particular a sketch
 * on a generated face or projected from the part would depend on its own copies. */
export function validateRoutes(p:CadPartDocument,refreshing=false){
  const items=[...(objectsOf(p)??[]),...excludedOf(p)];
  const paths=routesOf(items);
  if(!paths.length)return;
  const curvesById=new Map(p.constructions?.map(c=>[String(c.id),c]));
  const sketches=new Map(p.sketches.map(s=>[String(s.id),s]));
  let pieces=0;
  for(const path of paths)for(const piece of path.pieces){
    if(++pieces>1024)throw Error('Для детали допустимо до 1024 участков траекторий');
    if(piece.sketchId){
      const s=sketches.get(piece.sketchId);
      if(!s||!s.entities.some(e=>e.id===piece.id&&e.type===piece.tool))
        throw Error('Кривая эскиза задаёт путь массива. Сначала отвяжите его.');
      if(s.projections?.length||!['XY','XZ','YZ'].includes(s.support))
        throw Error('Циклическая связь массива. Нужен независимый эскиз на базовой плоскости.');
    }else{
      const c=curvesById.get(piece.id);
      if(!c||!Object.hasOwn(curves,c.tool)||c.tool==='group'||c.tool!==piece.tool||c.sketchId||c.link)
        throw Error('Исходная кривая задаёт траекторию. Перед удалением или заменой отвяжите массив.');
    }
  }
  if(refreshing)return;
  // A sketch driver can differ from its saved solver seeds. Only check
  // cached positions synchronously when the entire path is explicit.
  const cache=new Map<string,Span[]>();
  for(const item of items){
    const a=item.children&&item.pattern;
    if(a?.kind!=='positions'||!a.route||a.route.pieces.some(s=>s.sketchId))continue;
    const offsets=routeOffsets(p,a.route,a.count,a.spacing,cache);
    if(offsets.some((v,i)=>v.some((x,j)=>Math.abs(x-a.offsets[i][j])>1e-6)))
      throw Error('Положения копий не соответствуют траектории массива.');
  }
}

export function editPathSources(part:CadPartDocument,objects:Item[],edits:PathEdit[]){
  if(!Array.isArray(edits)||!edits.length||edits.length>128)throw Error('Проверьте изменения пути');
  const ids=new Set(routesOf(objects).flatMap(r=>r.pieces.filter(s=>!s.sketchId).map(s=>s.id)));
  const next=part.constructions?.slice()??[];
  for(const change of edits){
    const i=next.findIndex(c=>c.id===change?.id),item=next[i];
    if(!item||!ids.delete(item.id)||!Object.hasOwn(curves,item.tool)||item.link||item.sketchId)
      throw Error('Выберите исходную кривую пути');
    next[i]={...item,values:structuredClone(change.values)};
  }
  return next;
}
