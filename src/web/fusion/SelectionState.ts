import type {CadBodyId} from '../../contracts/ids';
import type {CadPlaneName} from '../../contracts/commands';
import type {CadRenderModel,CadViewportPick} from '../../contracts/render';
import {clearPartSketchSelection} from '../PartSketchSelection';
import type {CadRenderMesh} from '../../contracts/render';
import type {CadPartDocument} from '../../contracts/document';
import type {Item} from '../../contracts/objects';
import type {Volume} from './SelectionVolume';
import {allKinds,body,canonical,candidates,combine,growFaces,key,type Kind,type Target,type SceneBody} from './SelectionGeometry';

export type Mode='window'|'paint'|'free';
export type Query='size'|'boundary'|'name'|'region'|'filters';
export type State={
  ready:boolean;mode:Mode|null;query:Query|null;kinds:readonly Kind[];append:boolean;colored?:boolean;groups?:boolean;
  targets:Target[];preview:Target[]|null;volume?:Volume;
  barriers:Target[];seed:Target|null;pickSeed:boolean;anchor?:string;
};
type Adapter={
  records:SceneBody[];
  center:(mesh:CadRenderMesh)=>Volume['center'];
  within:(mesh:CadRenderMesh,v:Volume)=>boolean;
};
type Stage={
  document:Readonly<CadPartDocument>;renderModel:CadRenderModel|null;
  selectedBodyId:CadBodyId|null;selectedPlane:CadPlaneName|null;selectedPick?:CadViewportPick|null;
  onBodySelect:(id:CadBodyId|null,pick?:CadViewportPick)=>void;
};
const dialog={query:null,preview:null,volume:undefined,barriers:[],seed:null,pickSeed:false,anchor:undefined};
const idle:State={...dialog,ready:false,mode:null,kinds:allKinds,append:false,targets:[]};
let state=idle,stage:Stage|null=null,adapter:Adapter|null=null;
const subscribers=new Set<()=>void>();
export const subscribeSelection=(fn:()=>void)=>{subscribers.add(fn);return ()=>{subscribers.delete(fn);};};
export const snapshot=()=>state;
export const scene=()=>adapter;
export const selectedFor=(part:Readonly<CadPartDocument>)=>stage?.document===part?state.targets:[];
export const patch=(change:Partial<State>)=>{
  state={...state,...change};
  subscribers.forEach(fn=>fn());
};
function sync(force=false){
  const first=adapter?.records[0]?.source;
  const ready=!!stage&&!!first&&!!stage.renderModel?.meshes.includes(first);
  if(force||state.ready!==ready)patch({...idle,ready});
}
export function attachSelection(value:Adapter){
  adapter=value;sync(true);
  return ()=>{if(adapter===value){adapter=null;sync();}};
}
export function setStage(value:Stage|null){
  const previous=stage;
  stage=value;
  sync(previous?.document!==stage?.document||previous?.renderModel!==stage?.renderModel);
  if(!state.ready||!previous||!stage||!state.targets.length)return;
  if(stage.selectedPlane!==previous.selectedPlane||stage.selectedPick!==previous.selectedPick||
    stage.selectedBodyId!==previous.selectedBodyId){
    const target=state.targets.length===1?state.targets[0]:null;
    const matches=stage.selectedPick?target===stage.selectedPick:
      stage.selectedBodyId?target?.bodyId===stage.selectedBodyId:!stage.selectedPlane;
    if(!matches)patch({...dialog,targets:[]});
  }
}

function current(){
  if(state.targets.length||!stage||!adapter)return state.targets;
  if(stage.selectedPick){
    const p=stage.selectedPick;
    const record=adapter.records.find(r=>r.source.meshId===p.meshId);
    return record?[canonical(p,record)]:[];
  }
  return !stage.selectedBodyId?[]:adapter.records.filter(r=>r.source.bodyId===stage?.selectedBodyId).map(r=>body(r.source));
}
export function commit(targets:Target[],logic:'replace'|'add'|'toggle'='replace'){
  if(!state.ready||!stage||!adapter)return;
  const next=combine(current(),targets,logic);
  const target=next.length===1?next[0]:null;
  const pick=target&&target.kind!=='body'?target:undefined;
  // A single engineering body can contain many independent ASA 3D objects.
  // Never colour all of those meshes when the user chose just one.
  const share=target?.kind==='body'&&adapter.records.some(r=>r.source.bodyId===target.bodyId&&r.source.meshId!==target.meshId);
  patch({...dialog,targets:next});
  clearPartSketchSelection(stage.document);
  stage.onBodySelect(!share&&target?.bodyId||null,pick);
}
export function stop(clear:boolean){
  if(clear)commit([]);
  patch({...dialog,mode:null,append:false,kinds:allKinds});
}
export function closeQuery(){patch(dialog);}
export function openQuery(query:Query){
  const selected=current();
  const anchor=selected.at(-1)?.meshId;
  patch({...dialog,query,mode:null,anchor});
}
export function pickBoundary(target?:Target){
  if(!target||target.kind==='body')return;
  const seed=state.pickSeed?target:state.seed;
  const barriers=state.pickSeed?state.barriers:combine(state.barriers,[target],'toggle');
  const record=adapter?.records.find(r=>r.source.meshId===seed?.meshId);
  patch({barriers,seed,preview:record?growFaces(record,barriers,seed):[]});
}
export function priority(kinds:readonly Kind[]){
  patch({...dialog,kinds});
  if(current().length)commit(current().filter(t=>kinds.includes(t.kind)));
}
export function invert(){
  const selected=current();
  const kinds=state.kinds===allKinds?(selected.length?[...new Set(selected.map(t=>t.kind))]:['body' as const]):state.kinds;
  const without=new Set(selected.map(key));
  const result:Target[]=[];
  for(const record of adapter?.records??[])
    for(const t of candidates(record,kinds))if(!without.has(key(t)))result.push(t);
  commit(result);
}

export function preselected(part:Readonly<CadPartDocument>,items:Item[]){
  const ids=new Set((stage?.document===part?current():[]).map(p=>p.meshId));
  if(!ids.size)return;
  function includes(item:Item):boolean{
    return ids.has(item.id)||!!item.children?.some(includes);
  }
  return items.filter(includes).map(item=>item.id);
}
