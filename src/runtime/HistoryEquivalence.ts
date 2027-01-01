import type {CadPartDocument,CadStableReference} from '../contracts/document';
import type {CadRuntimeAdapter,CadRuntimeRequest} from '../contracts/runtime';
import {resolveFace,type EdgeSig,type FaceSig} from './FaceProperties';
import {withWasmScope} from '../../vendor/toubkal/src/utils/WasmScope';
import {resolveModelEdge} from './resolveModelEdge';
import {integrationMode,shapeMass,type SolidMass} from './ShapeAnalysis';

type Replay={runtime:CadRuntimeAdapter;shapes:ReadonlyMap<string,any>};
type Measure=(shape:any,center:boolean)=>SolidMass;
type Delta={values:number[];before:any;after:any};
const close=(a:number,b:number)=>Math.abs(a-b)<=1e-7+Math.max(Math.abs(a),Math.abs(b))*1e-10;

function exact(oc:any,shape:any,ref:CadStableReference){
  const match=ref.locator.kind==='face'?resolveFace(oc,shape,ref.locator as unknown as FaceSig):
    ref.locator.kind==='edge'?resolveModelEdge(oc,shape,ref.locator as unknown as EdgeSig):undefined;
  return match&&!match.rejected&&match.score<1e-9;
}

/** Difference of material between the two adjacent history states. Compare
 * the first moments too: a hole at another location can have the same size. */
function contributions(oc:any,part:CadPartDocument,{shapes}:Replay,start:number,end:number,measure:Measure){
  const result=new Map<string,Delta>();
  const prior=part.features.slice(0,start).reverse().find(f=>!f.suppressed)!;
  const moments=(shape:any)=>{
    const {volume,centerOfMass}=measure(shape,true);
    if(!centerOfMass||!Number.isFinite(volume))throw Error('Не удалось измерить тело после операции');
    return [volume,...centerOfMass.map(c=>c*volume)];
  };
  if(!prior)throw Error('Не найдена активная исходная операция');
  let shape=shapes.get(prior.id);
  let before=moments(shape);
  const refs=new Map(part.stableReferences.map(r=>[r.id,r]));
  const rims=new Map<string,CadStableReference[]>();
  for(const f of part.features.slice(start,end+1)){
    if(f.type!=='fillet'&&f.type!=='chamfer')continue;
    for(const id of f.inputReferences){
      const ref=refs.get(id);
      if(!ref?.ownerFeatureId||ref.locator.curve!=='circle')continue;
      const list=rims.get(ref.ownerFeatureId)??[];
      list.push(ref);rims.set(ref.ownerFeatureId,list);
    }
  }
  for(const f of part.features.slice(start)){
    if(f.suppressed)continue;
    // A best-effort match is not sufficient when the execution order changes.
    for(const id of f.inputReferences){
      const ref=refs.get(id);
      if(!ref||!exact(oc,shape,ref))throw Error('Перестановка меняет привязку «'+f.name+'»');
    }
    // A circular profile on the same axis is insufficient evidence of
    // ownership if that edge was already present before drilling.
    if(f.type==='cut-extrude')for(const ref of rims.get(f.id)??[]){
      const edge=resolveModelEdge(oc,shape,ref.locator as unknown as EdgeSig);
      if(edge.index>=0&&edge.score<1e-9)throw Error('Ребро существовало до выреза «'+f.name+'». Проверьте привязку');
    }
    const previous=shape;
    shape=shapes.get(f.id);
    const after=moments(shape);
    result.set(f.id,{values:after.map((value,i)=>value-before[i]),before:previous,after:shape});
    before=after;
  }
  for(const r of part.stableReferences){
    if(!r.ownerFeatureId||!result.has(r.ownerFeatureId))continue;
    if(!exact(oc,shapes.get(r.ownerFeatureId),r))
      throw Error('Перестановка меняет опорную грань или ребро');
  }
  return {result,swap:shapes.get(part.features[end].id),final:shape};
}

// Integrating periodic surfaces can perturb a first moment near zero. In
// that case compare the actual added and removed solids in both directions.
function sameDelta(oc:any,a:Delta,b:Delta){
  return withWasmScope(scope=>{
    const progress=scope.keep(new oc.Message_ProgressRange_1());
    const cut=(left:any,right:any)=>{
      const op=scope.keep(new oc.BRepAlgoAPI_Cut_3(left,right,progress));
      if(!op.IsDone())throw Error('Не удалось сравнить изменения материала');
      const shape=scope.keep(op.Shape());
      if(shape.IsNull())throw Error('Не удалось определить разность тел');
      return shape;
    };
    const solid=(shape:any)=>scope.keep(new oc.TopExp_Explorer_2(shape,
      oc.TopAbs_ShapeEnum.TopAbs_SOLID,oc.TopAbs_ShapeEnum.TopAbs_SHAPE)).More();
    let changed=false;
    for(const [to,from] of [['after','before'],['before','after']] as const){
      const l=cut(a[to],a[from]),r=cut(b[to],b[from]);
      if(!solid(l)){if(solid(r))return false;continue;}
      if(!solid(r)||solid(cut(l,r))||solid(cut(r,l)))return false;
      changed=true;
    }
    return changed;
  });
}

// Equal volumes alone do not prove equivalence. Both solids must occupy
// their entire common volume, at the end of the swap and after all later edits.
function sameSolid(oc:any,a:any,b:any,measure:Measure){
  const progress=new oc.Message_ProgressRange_1();
  let operation,common;
  try{
    operation=new oc.BRepAlgoAPI_Common_3(a,b,progress);
    operation.Build(progress);
    if(!operation.IsDone())throw Error('Не удалось сравнить тела');
    common=operation.Shape();
    const shared=measure(common,false).volume;
    if(!(shared>0)||!close(shared,measure(a,false).volume)||!close(shared,measure(b,false).volume))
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
    // A coarser integral can shift a near-zero first moment on a symmetric
    // slot or a polynomial surface. Keep the dedicated periodic ellipse rule.
    const mode=integrationMode(before);
    const measure:Measure=(shape,center)=>shapeMass(oc,shape,mode==='rational'?'rational':'spans',
      center,mode==='spans'?1e-10:1e-8);
    const left=contributions(oc,before,a,start,end,measure),right=contributions(oc,after,b,start,end,measure);
    for(const f of before.features.slice(start)){
      if(f.suppressed)continue;
      const l=left.result.get(f.id)!,r=right.result.get(f.id);
      if(!r||(l.values.some((n,i)=>!close(n,r.values[i]))&&(!mode||!sameDelta(oc,l,r))))
        throw Error('При перестановке меняется материал операции «'+f.name+'»');
    }
    sameSolid(oc,left.swap,right.swap,measure);
    if(left.final!==left.swap)sameSolid(oc,left.final,right.final,measure);
  }finally{a.runtime.dispose();b.runtime.dispose();}
}
