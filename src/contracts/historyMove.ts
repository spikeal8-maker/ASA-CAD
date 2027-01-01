import type {CadFeature,CadPartDocument} from './document';
import type {CadFeatureId} from './ids';
import {dependencies,intervals} from './historyGraph';
import {family,transferBlocker} from './historyTransfer';

type Step=Pick<CadFeature,'id'|'name'>;
export type HistoryDestination=Step&{start:number;stop:number};
export type HistoryMove={ok:false;reason:string;leader?:CadFeatureId}|{
  ok:true;group:Step[];dependentIds:CadFeatureId[];order:CadFeatureId[];review:boolean;
  destinations:HistoryDestination[];
};
const fail=(reason:string):HistoryMove=>({ok:false,reason});

/** targetId always identifies the leader of the group to cross last.
 * Without it, move by one group as in the original up/down commands.
 * Never expose a destination across a disabled or unsupported group. */
export function planHistoryMove(p:Readonly<CadPartDocument>,id:CadFeatureId,op:'up'|'down',
  targetId?:CadFeatureId):HistoryMove{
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
  const own=groups[at],step=op==='up'?-1:1;
  if(index!==own.start){
    const leader=p.features[own.start];
    return {ok:false,leader:leader.id,reason:'В группе есть зависимые операции. Перемещайте «'+leader.name+'»'};
  }
  if(!groups[at+step])return fail(op==='up'?'Перенести выше исходного тела нельзя':'Это последняя группа операций');
  const to=targetId===undefined?at+step:groups.findIndex(g=>p.features[g.start].id===targetId);
  if(to<0||(to-at)*step<=0)return fail('Выберите начало другой группы в нужном направлении');
  const destinations:HistoryDestination[]=[];
  for(let i=at;groups[i];i+=step){
    const {start,stop}=groups[i];
    const reason=transferBlocker(p,parents,start,stop);
    if(reason){
      if((i-to)*step<=0)return fail(reason);
      break;
    }
    const {id,name}=p.features[start];
    if(i!==at)destinations.push({id,name,start,stop});
  }
  const first=groups[Math.min(at,to)].start,last=groups[Math.max(at,to)].stop;
  const split=step<0?own.start:own.stop+1;
  const review=targetId!==undefined||last-first>1||
    family(p.features[first])!==family(p.features[split])||
    parents.some((items,i)=>i>=first&&(items.size||pinned.has(i)))||
    p.features.slice(first,last+1).some(f=>f.type==='cut-extrude'&&(f.parameters.end==='blind'||f.parameters.hole));
  const descendants=new Set([own.start]);
  for(let i=own.start+1;i<=own.stop;i++){
    if([...parents[i]].some(src=>descendants.has(src)))descendants.add(i);
  }
  // Rotate two contiguous ranges. Preserve the order of every crossed group.
  const ids=p.features.map(f=>f.id);
  const order=ids.slice(0,first).concat(ids.slice(split,last+1),ids.slice(first,split),ids.slice(last+1));
  const group=p.features.slice(own.start,own.stop+1).map(({id,name})=>({id,name}));
  descendants.delete(own.start);
  return {ok:true,order,group,dependentIds:[...descendants].map(i=>p.features[i].id),review,destinations};
}
