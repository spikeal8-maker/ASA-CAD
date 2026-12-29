import {useEffect,useMemo,useState} from 'react';
import {mmPerUnit} from '../../application/drawingViews';
import type {PartModelStageProps} from '../PartModelStage';
import {dot,minus,plus,times,unit,type V3} from '../../contracts/spatial';
import {modelPaths} from '../fusion/SelectionPath';
import {meshSource} from '../fusion/FusionMeshExport';
import {Result} from './SketchInspection';

type Edge=ReturnType<typeof modelPaths>[number];
const ends=(points:V3[])=>[0,points.length-1].map((i,n)=>({
  p:points[i],dir:unit(minus(points[i+(n?-1:1)],points[i])),
}));
function connection(a:Edge,b:Edge){
  return ends(a.points).flatMap(u=>ends(b.points).map(v=>({
    distance:Math.hypot(...minus(u.p,v.p)),angle:Math.acos(Math.min(1,Math.max(-1,-dot(u.dir,v.dir))))*180/Math.PI,
  }))).sort((a,b)=>a.distance-b.distance)[0];
}
function deviation(a:Edge,b:Edge){
  let max=0;
  // Directed Hausdorff distance on a discretized rim. Sample along arc
  // length so a long straight edge does not collapse to two endpoints.
  const segments=b.points.slice(1).map((p,i)=>{
    const start=b.points[i],v=minus(p,start);
    return {start,v,len:dot(v,v)};
  });
  let j=0,base=0;
  for(let i=0;i<=256;i++){
    const x=a.distance*i/256;
    let v=minus(a.points[j+1],a.points[j]),l=Math.hypot(...v);
    while(j<a.points.length-2&&x>base+l){
      base+=l;j++;v=minus(a.points[j+1],a.points[j]);l=Math.hypot(...v);
    }
    const p=plus(a.points[j],times(v,l?(x-base)/l:0));
    let best=Infinity;
    for(const s of segments){
      const delta=minus(p,s.start);
      const t=s.len?Math.min(1,Math.max(0,dot(delta,s.v)/s.len)):0;
      best=Math.min(best,Math.hypot(...minus(delta,times(s.v,t))));
    }
    max=Math.max(max,best);
  }
  return max;
}

export function MeasureEdges({stage,id}:{stage:PartModelStageProps;id:string}){
  const paths=useMemo(()=>modelPaths(meshSource()?.entries??[]),[stage.renderModel]);
  const [values,set]=useState<number[]>([]);
  useEffect(()=>{
    const p=stage.selectedPick;
    if(p?.kind!=='edge')return;
    const i=paths.findIndex(e=>e.meshId===p.meshId&&e.segment===p.segmentIndex);
    if(i>=0)set(list=>list.length===1&&list[0]!==i?[...list,i]:[i]);
  },[stage.selectedPick,paths]);
  const a=paths[values[0]],b=paths[values[1]],mm=mmPerUnit[stage.document.units];
  const comparison=useMemo(()=>{
    if(!a||!b)return null;
    if(id==='part.measureDeviation')return <Result name="deviation" label="Взаимное отклонение"
      value={mm*Math.max(deviation(a,b),deviation(b,a))} unit="мм"/>;
    if(a.closed||b.closed)return <p role="alert">Для проверки стыка выберите два незамкнутых ребра.</p>;
    const joint=connection(a,b);
    return <>
      <Result name="gap" value={mm*joint.distance} label="Зазор между концами" unit="мм"/>
      {id==='part.checkTangency'&&<Result name="angle" value={joint.angle} label="Излом" unit="°"/>}
      <p>{joint.distance*mm>1e-5?'Разрыв':id==='part.checkContinuity'?'Непрерывное соединение':
        joint.angle<.01?'Касательное соединение':'Обнаружен излом'}</p>
    </>;
  },[a,b,id,mm]);
  return <>
    <p>Выберите два ребра модели.</p>
    {[0,1].map(k=><select key={k} aria-label={'Ребро '+(k+1)} value={values[k]??''}
      disabled={k===1&&!a} onChange={e=>{
        const next=values.slice();next[k]=Number(e.target.value);set(next);
      }}>
      <option disabled value="">Ребро {k+1}</option>
      {paths.map((path,i)=><option key={i} value={i} disabled={i===values[1-k]}>{path.label}</option>)}
    </select>)}
    {comparison}
    <small>Оценка по хордам рёбер{id==='part.measureDeviation'?' в 257 точках в каждом направлении':''}.</small>
  </>;
}
