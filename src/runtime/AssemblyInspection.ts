import {hingeContact} from './HingeContact';
import {withWasmScope} from '../../vendor/toubkal/src/utils/WasmScope';
import type {CadSketchSolverAdapter} from '../contracts/sketchSolver';
import type {CadAssemblyDocument,CadTransform} from '../contracts/document';
import {validPose} from '../contracts/jointTransforms';
import {severity,tolerance,type CheckOptions,type Contact,type Inspection,type Position,type Progress} from '../contracts/assemblyInspection';
import {boxDistance,place,measureContact,translationWindow} from './AssemblyContact';
import {OpenCascadePartRuntime} from './OpenCascadePartRuntime';
import {SolvedSketchPartRuntimeAdapter} from './SolvedSketchPartRuntimeAdapter';

type Body={local:any;i:number};
type At=(t:number)=>Position;
function fractions(oc:any,source:Body[],steps:number,at:At){
  if(!steps)return [0];
  const times=new Set(Array.from({length:steps+1},(_,i)=>i/steps));
  const start=at(0).poses,end=at(1).poses;
  withWasmScope(s=>{
    const boxes=source.map(({local,i})=>place(oc,s,local,start[i]).box);
    const delta=({i}:Body)=>end[i].translation.map((v,k)=>v-start[i].translation[k]);
    const straight=({i}:Body)=>end[i].rotationQuaternion.every((x,j)=>Math.abs(x-start[i].rotationQuaternion[j])<1e-10);
    for(let i=0;i<source.length;i++)for(let j=0;j<i;j++){
      if(!straight(source[i])||!straight(source[j]))continue;
      const b=delta(source[j]),relative=delta(source[i]).map((v,k)=>v-b[k]);
      if(Math.hypot(...relative)<tolerance)continue;
      const window=translationWindow(boxes[i],boxes[j],relative);
      if(!window)continue;
      const {lo,hi}=window;
      // The midpoint alone can put a shaft entirely inside a bore. Also
      // probe both flanks of a crossing missed by a coarse user step.
      for(const r of (hi-lo)*steps<4?[.5,.25,.75]:[.5]){
        const t=lo+(hi-lo)*r;
        if(times.size<steps+129&&Math.abs(t*steps-Math.round(t*steps))>1e-8)times.add(t);
      }
    }
  });
  return [...times].sort((a,b)=>a-b);
}

function inspectFrames(oc:any,doc:CadAssemblyDocument,bodies:Body[],at:At,options:CheckOptions,notify:Progress):Inspection{
  const {travel,clearance}=options;
  const regular=fractions(oc,bodies,travel?.steps??0,at);
  const hinge=travel&&hingeContact(oc,doc,bodies,at,travel);
  const times=hinge?[...new Set([...regular,...hinge.samples])].sort((a,b)=>a-b):regular;
  let queries=0,total=0;
  // Retain only the last answer per pair, never native handles from another frame.
  const cache=new Map<number,{key:string;contact?:Contact}>();
  const frames=times.map((t,idx)=>{
    const frame=at(t);
    const pairs:Contact[]=[];
    withWasmScope(scope=>{
      const placed=bodies.map(({local,i})=>{
        const pose:CadTransform=frame.poses[i];
        if(!validPose(pose))throw Error('Проверьте положение детали '+(i+1));
        return {...place(oc,scope,local,pose),key:JSON.stringify(pose),i};
      });
      for(let j=0;j<placed.length;j++)for(let k=0;k<j;k++){
        const a=placed[k],b=placed[j],distance=boxDistance(a.box,b.box);
        if(distance>clearance+tolerance)continue;
        const id=j*placed.length+k,key=a.key+'|'+b.key;
        let item=cache.get(id);
        if(!item||item.key!==key){
          if(++queries>16000)throw Error('Слишком много пар. Уменьшите число интервалов или исключите лишние детали.');
          const m=measureContact(oc,a.shape,b.shape,distance===0,clearance);
          item={key,contact:m?{a:a.i,b:b.i,...m}:undefined};
          cache.set(id,item);
        }
        if(item.contact){
          if(++total>50000)throw Error('Слишком много совпадений. Уменьшите диапазон или зазор.');
          pairs.push(item.contact);
        }
      }
    });
    notify(Math.round(20+80*(idx+1)/times.length));
    pairs.sort((a,b)=>severity(b)-severity(a)||b.volume-a.volume||a.gap-b.gap);
    return {...frame,pairs};
  });
  return {frames,count:bodies.length,...hinge&&{hinge:{checks:hinge.checks,incomplete:hinge.incomplete,arm:hinge.arm,stationary:hinge.stationary}}};
}

export async function inspectAssembly(oc:any,newSolver:()=>CadSketchSolverAdapter,assembly:CadAssemblyDocument,
  options:CheckOptions,at:At,notify:Progress=()=>{}):Promise<Inspection>{
  if(!Number.isFinite(options.clearance)||options.clearance<0)throw Error('Укажите неотрицательный зазор');
  const targets=assembly.occurrences.map((o,i)=>({o,i})).filter(({o})=>!o.suppressed&&(o.visible||options.includeHidden));
  if(targets.length<2)throw Error('Выберите минимум две детали для проверки');
  if(targets.length>128)throw Error('За один расчёт можно проверить до 128 деталей');
  const loaded=new Map<string,any>(),owned:SolvedSketchPartRuntimeAdapter[]=[],bodies:Body[]=[];
  try{
    for(const {o,i} of targets){
      if(!o.part)throw Error('Сначала закрепите версию детали «'+o.name+'»');
      if(o.part.units!==assembly.units)throw Error('Единицы сборки и детали «'+o.name+'» различаются');
      const key=JSON.stringify(o.part);
      if(!loaded.has(key)){
        const core=new OpenCascadePartRuntime(oc);
        const runtime=new SolvedSketchPartRuntimeAdapter(core,newSolver());
        owned.push(runtime);
        const status=await runtime.recompute(o.part);
        const shape=runtime.getMeasurementShape()?.shape;
        if(!status.ok||!shape||!(Number(core.getLastAnalysis()?.volume)>0))
          throw Error('Нет объёмного тела для расчёта в детали «'+o.name+'». Проверьте построение.');
        loaded.set(key,shape);
      }
      bodies.push({local:loaded.get(key),i});
      notify(Math.round(20*bodies.length/targets.length));
    }
    return inspectFrames(oc,assembly,bodies,at,options,notify);
  }finally{for(const r of owned)r.dispose();}
}
