import type {CadPartDocument} from './document';
import type {Item} from './objects';

const profile=new Set(['extrude','revolve','cut-extrude','cut-revolve']);

/** Every edge uses a stored id. A captured face is a reference to its
 * particular modelling step, even when a later step has a similar face. */
export function dependencies(p:Readonly<CadPartDocument>){
  const index=new Map(p.features.map((f,i)=>[String(f.id),i]));
  if(index.size!==p.features.length)throw Error('В истории повторяется идентификатор операции');
  const refs=new Map(p.stableReferences.map(r=>[String(r.id),r]));
  const sketches=new Map(p.sketches.map(s=>[String(s.id),s]));
  if(refs.size!==p.stableReferences.length||sketches.size!==p.sketches.length)
    throw Error('Повторяется идентификатор эскиза или опоры');
  const pinned=new Set<number>();
  const parents=p.features.map((f,i)=>{
    const sources=new Set<number>();
    function link(id:string){
      const owner=index.get(id);
      if(owner===undefined)throw Error('Для «'+f.name+'» не найдена исходная операция');
      if(owner>=i)throw Error('Нарушена последовательность или есть цикл зависимостей «'+f.name+'»');
      if(!f.suppressed&&p.features[owner].suppressed)throw Error('Сначала включите «'+p.features[owner].name+'»');
      sources.add(owner);
    }
    function reference(id:string,support=false){
      const ref=refs.get(id);
      if(support&&ref?.semanticRole==='construction-plane'&&!ref.ownerFeatureId)return;
      if(!ref?.ownerFeatureId)throw Error('Не найдена ссылка на исходную геометрию «'+f.name+'»');
      link(ref.ownerFeatureId);
    }
    if(!Array.isArray(f.inputReferences))throw Error('В истории отсутствуют данные о связях');
    for(const id of f.inputReferences)reference(id);
    if(profile.has(f.type)){
      const s=sketches.get(String(f.parameters.sketchId));
      if(!s)throw Error('Не найден исходный эскиз «'+f.name+'»');
      if(!['XY','YZ','XZ'].includes(s.support))reference(s.support,true);
      for(const proj of s.projections??[])link(proj.owner);
    }
    if(f.type==='objects'){
      const walk=(o:Item)=>{if(o.children)o.children.forEach(walk);else if(o.planeSupport)link(o.planeSupport);};
      for(const items of [f.parameters.objects,f.parameters.excluded])if(Array.isArray(items))items.forEach(walk);
    }
    return sources;
  });
  // Even an unused sketch or curve must still resolve after the exchange.
  const pin=(id:string)=>{
    const i=index.get(id);
    if(i===undefined)throw Error('Для эскиза или кривой не найдена исходная операция');
    pinned.add(i);
  };
  for(const r of p.stableReferences)if(r.ownerFeatureId)pin(r.ownerFeatureId);
  for(const s of p.sketches){
    for(const link of s.projections??[])pin(link.owner);
  }
  for(const c of p.constructions??[])if(c.link?.owner)pin(c.link.owner);
  return {parents,pinned};
}

/** Disjoint intervals are reversible. Include intervening steps explicitly:
 * moving only the endpoints would change execution order inside the chain.
 * The fixed base precedes every group and never joins a movable interval. */
export function intervals(parents:Set<number>[]){
  const end=parents.map((_,i)=>i);
  parents.forEach((sources,i)=>{
    for(const src of sources)if(src>0)end[src]=i;
  });
  const groups:{start:number;stop:number}[]=[];
  for(let i=1;i<end.length;){
    const start=i;
    let stop=end[i];
    while(i<=stop)stop=Math.max(stop,end[i++]);
    groups.push({start,stop});
  }
  return groups;
}
