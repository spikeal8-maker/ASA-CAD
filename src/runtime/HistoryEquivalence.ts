import type {CadPartDocument,CadStableReference} from '../contracts/document';
import type {CadRuntimeAdapter,CadRuntimeRequest} from '../contracts/runtime';
import {resolveFace,type EdgeSig,type FaceSig} from '../../vendor/toubkal/src/services/StableRef';
import {resolveModelEdge} from './resolveModelEdge';
import {shapeMass,shapeVolume} from './ShapeAnalysis';

type Replay={runtime:CadRuntimeAdapter;shapes:ReadonlyMap<string,any>};
const close=(a:number,b:number)=>Math.abs(a-b)<=1e-7+Math.max(Math.abs(a),Math.abs(b))*1e-10;

function exact(oc:any,shape:any,ref:CadStableReference){
  const match=ref.locator.kind==='face'?resolveFace(oc,shape,ref.locator as unknown as FaceSig):
    ref.locator.kind==='edge'?resolveModelEdge(oc,shape,ref.locator as unknown as EdgeSig):undefined;
  return match&&!match.rejected&&match.score<1e-9;
}

/** Difference of material between the two adjacent history states. Compare
 * the first moments too: a hole at another location can have the same size. */
function contributions(oc:any,part:CadPartDocument,{shapes}:Replay,start:number,end:number){
  const result=new Map<string,number[]>();
  const prior=part.features.slice(0,start).reverse().find(f=>!f.suppressed)!;
  const moments=(shape:any)=>{
    const {volume,centerOfMass}=shapeMass(oc,shape,true);
    if(!centerOfMass||!Number.isFinite(volume))throw Error('Не удалось измерить тело после операции');
    return [volume,...centerOfMass.map(c=>c*volume)];
  };
  if(!prior)throw Error('Не найдена активная исходная операция');
  let shape=shapes.get(prior.id);
  let before=moments(shape);
  const refs=new Map(part.stableReferences.map(r=>[r.id,r]));
  for(const f of part.features.slice(start)){
    if(f.suppressed)continue;
    // A best-effort match is not sufficient when the execution order changes.
    for(const id of f.inputReferences){
      const ref=refs.get(id);
      if(!ref||!exact(oc,shape,ref))throw Error('Перестановка меняет привязку «'+f.name+'»');
    }
    shape=shapes.get(f.id);
    const after=moments(shape);
    result.set(f.id,after.map((value,i)=>value-before[i]));
    before=after;
  }
  for(const r of part.stableReferences){
    if(!r.ownerFeatureId||!result.has(r.ownerFeatureId))continue;
    if(!exact(oc,shapes.get(r.ownerFeatureId),r))
      throw Error('Перестановка меняет опорную грань или ребро');
  }
  return {result,swap:shapes.get(part.features[end].id),final:shape};
}

// Equal volumes alone do not prove equivalence. Both solids must occupy
// their entire common volume, at the end of the swap and after all later edits.
function sameSolid(oc:any,a:any,b:any){
  const progress=new oc.Message_ProgressRange_1();
  let operation,common;
  try{
    operation=new oc.BRepAlgoAPI_Common_3(a,b,progress);
    operation.Build(progress);
    if(!operation.IsDone())throw Error('Не удалось сравнить тела');
    common=operation.Shape();
    const shared=shapeVolume(oc,common,true);
    if(!(shared>0)||!close(shared,shapeVolume(oc,a,true))||!close(shared,shapeVolume(oc,b,true)))
      throw Error('Перестановка изменила форму детали');
  }finally{common?.delete();operation?.delete();progress.delete();}
}

/** Separate OCC owners keep the displayed body, measurement cache and any
 * references to it valid if the proposed order fails at any stage. */
export async function verifyHistoryMove(oc:any,before:CadPartDocument,after:CadPartDocument,
  owner:CadRuntimeRequest,fork:()=>Replay){
  if(!owner.isCurrent())throw Error('Документ изменился');
  const a=fork(),b=fork();
  try{
    const start=before.features.findIndex((f,i)=>f.id!==after.features[i]?.id);
    let end=before.features.length-1;
    while(end>=start&&end>=0&&before.features[end].id===after.features[end]?.id)end--;
    if(start<1||end<=start||before.features.length!==after.features.length)throw Error('Проверьте порядок операций');
    for(const [runtime,part] of [[a.runtime,before],[b.runtime,after]] as const){
      const r=await runtime.recompute(part);
      if(!owner.isCurrent())throw Error('Документ изменился');
      if(!r.ok)throw Error('Нельзя перестроить группу. '+(r.diagnostics[0]?.message??'Проверьте привязки'));
    }
    const left=contributions(oc,before,a,start,end),right=contributions(oc,after,b,start,end);
    for(const f of before.features.slice(start)){
      if(f.suppressed)continue;
      const values=right.result.get(f.id);
      if(!values||left.result.get(f.id)!.some((n,i)=>!close(n,values[i])))
        throw Error('При перестановке меняется материал операции «'+f.name+'»');
    }
    sameSolid(oc,left.swap,right.swap);
    if(left.final!==left.swap)sameSolid(oc,left.final,right.final);
  }finally{a.runtime.dispose();b.runtime.dispose();}
}
