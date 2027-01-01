import type {CadFeature,CadPartDocument} from './document';
import type {CadFeatureId} from './ids';
import type {Item} from './objects';
import {originPlaneFrame} from './sketchWorkplane';

type Step=Pick<CadFeature,'id'|'name'>;
export type HistoryMove={ok:false;reason:string;leader?:CadFeatureId}|{
  ok:true;group:Step[];dependentIds:CadFeatureId[];order:CadFeatureId[];review:boolean;
};
const fail=(reason:string):HistoryMove=>({ok:false,reason});
const profile=new Set(['extrude','revolve','cut-extrude','cut-revolve']);
const blend=(f:CadFeature)=>f.type==='fillet'||f.type==='chamfer';
function family(f:CadFeature){
  if(f.type==='extrude'||f.type==='revolve')return 'add';
  if(f.type==='cut-revolve'||f.type==='cut-extrude'&&(f.parameters.end==='through-all'||f.parameters.end==='blind')&&!f.parameters.hole)return 'cut';
}

// A circular rim of a single through-bore can be identified directly in its
// principal sketch plane. A coincident nearby line or partial arc cannot.
function boreRim(p:Readonly<CadPartDocument>,cut:CadFeature,edge:CadFeature){
  if(cut.type!=='cut-extrude'||cut.parameters.end!=='through-all'||family(cut)!=='cut')return false;
  const s=p.sketches.find(sketch=>sketch.id===cut.parameters.sketchId);
  if(!s||s.entities.length!==1||s.entities[0].type!=='circle'||
    s.support!=='XY'&&s.support!=='XZ'&&s.support!=='YZ')return false;
  const {center,diameter}=s.entities[0].data;
  const {u,v,normal}=originPlaneFrame(s.support==='XY'?'XY':s.support==='XZ'?'XZ':'YZ');
  return edge.inputReferences.every(id=>{
    const ref=p.stableReferences.find(r=>r.id===id);
    if(ref?.ownerFeatureId!==cut.id)return false;
    const {curve,mid,length,radius,axis}=ref.locator;
    if(curve!=='circle'||!Array.isArray(mid)||!Array.isArray(axis)||
      typeof radius!=='number'||typeof length!=='number')return false;
    return Math.abs(radius*2-diameter)<1e-7&&Math.abs(length-Math.PI*diameter)<1e-7&&
      normal.every((n,i)=>Math.abs(Math.abs(n)-Math.abs(axis[i]))<1e-8)&&
      [u,v].every((basis,i)=>Math.abs(basis.reduce((x,k,j)=>x+k*mid[j],0)-center[i])<1e-7);
  });
}

/** Every edge uses a stored id. A captured face is a reference to its
 * particular modelling step, even when a later step has a similar face. */
function dependencies(p:Readonly<CadPartDocument>){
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
function intervals(parents:Set<number>[]){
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

export function planHistoryMove(p:Readonly<CadPartDocument>,id:CadFeatureId,op:'up'|'down'):HistoryMove{
  const index=p.features.findIndex(f=>f.id===id);
  if(index<0)return fail('Операция отсутствует. Откройте историю заново');
  if(index===0)return fail('Исходное тело должно оставаться первым и участвовать в расчёте');
  if(op!=='up'&&op!=='down')return fail('Неизвестное направление перемещения');
  let graph:ReturnType<typeof dependencies>;
  try{graph=dependencies(p);}
  catch(e){return fail(e instanceof Error?e.message:'Проверьте связи операций');}
  const {parents,pinned}=graph;
  const groups=intervals(parents);
  const at=groups.findIndex(g=>g.stop>=index);
  const own=groups[at],next=groups[at+(op==='up'?-1:1)];
  if(index!==own.start){
    const leader=p.features[own.start];
    return {ok:false,leader:leader.id,reason:'В группе есть зависимые операции. Перемещайте «'+leader.name+'»'};
  }
  if(!next)return fail(op==='up'?'Перенести выше исходного тела нельзя':'Это последняя группа операций');
  const earlier=op==='up'?next:own,later=op==='up'?own:next;
  const first=earlier.start,last=later.stop;
  const kind=family(p.features[first]);
  let review=last-first>1||family(p.features[later.start])!==kind||parents.some((items,i)=>i>last&&(items.size||pinned.has(i)));
  const descendants=new Set([own.start]);
  for(let i=first;i<=last;i++){
    const f=p.features[i];
    if(f.suppressed)return fail('Сначала включите «'+f.name+'»');
    if(i>own.start&&i<=own.stop&&[...parents[i]].some(src=>descendants.has(src)))descendants.add(i);
    if(parents[i].size||pinned.has(i))review=true;
    if(blend(f)){
      // A blend captured on the whole stock after a cut may refer to a
      // pre-existing outside edge. Never attribute that edge to this cut.
      if(!parents[i].size||[...parents[i]].some(n=>!n||
          family(p.features[n])!=='add'&&!blend(p.features[n])&&!boreRim(p,p.features[n],f)))
        return fail('От исходной геометрии зависит «'+f.name+'». Нельзя перенести обработку этого ребра');
      continue;
    }
    if(!kind||!family(f))return fail('Перемещение «'+f.name+'» недоступно для этого типа операции');
    if(f.type==='cut-extrude'&&f.parameters.end==='blind')review=true;
  }
  const ids=p.features.map(f=>f.id);
  const order=ids.slice(0,first).concat(ids.slice(later.start,last+1),ids.slice(first,later.start),ids.slice(last+1));
  const group=p.features.slice(own.start,own.stop+1).map(({id,name})=>({id,name}));
  descendants.delete(own.start);
  return {ok:true,order,group,dependentIds:[...descendants].map(i=>p.features[i].id),review};
}
