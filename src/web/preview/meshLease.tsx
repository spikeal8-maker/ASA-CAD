import type {PreviewMesh} from '../../browser/PreviewWorker';

type Priority='warm'|'hover'|'open';
type Job={
  key:string;
  refs:Record<Priority,number>;
  result:Promise<PreviewMesh[]>;
  resolve(meshes:PreviewMesh[]):void;
  reject(error:Error):void;
  release?:number;
};
const budget=32*1024*1024;
const cache=new Map<string,{meshes:PreviewMesh[];bytes:number;viewed:boolean}>();
const waiting:Job[]=[];
let active:Job|undefined;
let worker:Worker|undefined;
let deadline:number|undefined;
let idle:number|undefined;
let bytes=0;

function remember(key:string,meshes:PreviewMesh[],viewed=false){
  const size=key.length*2+meshes.reduce((n,m)=>n+m.positions.byteLength+m.normals.byteLength+
    m.indices.byteLength+m.edges.byteLength,0);
  if(size>budget)return;
  while(cache.size>=12||bytes+size>budget){
    // Scrolling a long project list should evict speculative work first.
    // Bound both tiers together, including full document keys.
    const cold=Array.from(cache.keys()).find(k=>!cache.get(k)!.viewed);
    if(!viewed&&cold===undefined&&cache.size<10)return;
    const oldest=cold??cache.keys().next().value!;
    bytes-=cache.get(oldest)!.bytes;
    cache.delete(oldest);
  }
  bytes+=size;
  cache.set(key,{meshes,bytes:size,viewed});
}

function closeWorker(){
  clearTimeout(deadline);
  clearTimeout(idle);
  worker?.terminate();
  worker=undefined;
}

const rank=(job:Job)=>job.refs.open?3:job.refs.hover?2:job.refs.warm?1:0;
const cancel=(job:Job)=>job.reject(Error('Preview cancelled'));

// Limit the portal to one CAD heap. A click can pre-empt a speculative
// rebuild, while multiple consumers of the same revision share one job.
function pump(){
  clearTimeout(idle);
  waiting.sort((a,b)=>rank(b)-rank(a));
  if(active){
    if(!waiting.length||rank(active)>=rank(waiting[0]))return;
    // A parameter edit may supersede a snapshot while the worker is still
    // importing its first chunk. Reuse it if it finishes in the release grace
    // period instead of tearing down and booting another kernel immediately.
    if(!rank(active)&&active.release!==undefined)return;
    closeWorker();
    if(rank(active))waiting.push(active);
    else cancel(active);
    active=undefined;
  }
  const job=waiting.shift();
  if(!job){
    // Keep the initialised kernel for rapid switches, never for a whole session.
    if(worker)idle=window.setTimeout(closeWorker,15000);
    return;
  }
  // An assembly finishing just now may have satisfied a queued part request.
  const cached=cache.get(job.key);
  if(cached){
    if(rank(job)>1)cached.viewed=true;
    job.resolve(cached.meshes);
    pump();
    return;
  }
  active=job;
  function finish(meshes?:PreviewMesh[],detail?:string){
    if(active!==job)return;
    clearTimeout(deadline);
    clearTimeout(job!.release);
    active=undefined;
    if(meshes){
      remember(job!.key,meshes,rank(job!)>1);
      job!.resolve(meshes);
    }else{
      closeWorker();
      job!.reject(Object.assign(Error('CAD preview unavailable'),{detail}));
    }
    pump();
  }
  try{
    worker??=new Worker(new URL('../../browser/PreviewWorker.ts',import.meta.url));
    const current=worker;
    worker.onmessage=({data})=>{
      if(worker!==current||active!==job)return;
      if(!Array.isArray(data?.meshes)){finish(undefined,data?.detail);return;}
      const meshes:PreviewMesh[]=data.meshes;
      // Only a complete, authorised document can hit this key. No project IDs
      // or placements from the assembly are reused when previewing the part.
      for(const {key,first,end} of data.components??[]){
        if(!cache.has(key))remember(key,meshes.slice(first,end).map(m=>({...m,transform:undefined,occurrence:undefined})));
      }
      finish(meshes);
    };
    const onFailure=(event:Event)=>{
      if(worker===current)finish();
      else event.preventDefault(); // only a worker already terminated by this scheduler
    };
    worker.onerror=onFailure;
    worker.onmessageerror=onFailure;
    deadline=window.setTimeout(()=>finish(),40000);
    worker.postMessage(job.key);
  }catch{finish();}
}

function enqueue(key:string){
  let resolve!:Job['resolve'],reject!:Job['reject'];
  const result=new Promise<PreviewMesh[]>((ok,fail)=>{resolve=ok;reject=fail;});
  const job:Job={key,refs:{open:0,hover:0,warm:0},result,resolve,reject};
  waiting.push(job);
  return job;
}

// The key is the entire already authorised snapshot. No project lookups,
// credentials, persistent storage or cross-document id shortcuts.
export function acquireMesh(model:unknown,priority:Priority='open'){
  const key=JSON.stringify(model);
  const hit=cache.get(key);
  if(hit){
    if(priority!=='warm'){
      hit.viewed=true;
      cache.delete(key);cache.set(key,hit);
    }
    return {result:Promise.resolve(hit.meshes),release(){}};
  }
  const prior=active?.key===key?active:waiting.find(j=>j.key===key);
  if(!prior&&priority==='warm'&&waiting.filter(j=>rank(j)===1).length>=2)
    return {result:Promise.resolve([]),release(){}};
  const job=prior??enqueue(key);
  clearTimeout(job.release);
  job.release=undefined;
  job.refs[priority]++;
  pump();
  let released=false;
  return {result:job.result,release(){
    if(released)return;
    released=true;
    job.refs[priority]--;
    if(rank(job))return;
    if(active===job){
      // A hover may turn into a click while the portal rechecks access.
      job.release=window.setTimeout(()=>{
        if(active!==job||rank(job))return;
        closeWorker();
        active=undefined;
        cancel(job);
        pump();
      },priority==='warm'?0:priority==='open'?350:900);
      if(waiting.some(target=>rank(target)>1))pump();
    }else{
      const index=waiting.indexOf(job);
      if(index>=0){waiting.splice(index,1);cancel(job);}
    }
  }};
}

if(typeof window!=='undefined')window.addEventListener('pagehide',()=>{
  closeWorker();
  if(active){clearTimeout(active.release);cancel(active);active=undefined;}
  waiting.splice(0).forEach(cancel);
  cache.clear();bytes=0;
});
