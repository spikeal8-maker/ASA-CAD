import React,{useEffect,useState} from 'react';
import {sketchDeviation,sketchJoint} from '../../application/SketchInspection';
import {measureSketchEntities} from '../../application/SketchMeasurements';
import {mmPerUnit} from '../../application/drawingViews';
import type {CadSketch,CadPartDocument,CadSketchEntity} from '../../contracts/document';
import type {CadSolidEdgeResult,CadSolidFaceResult} from '../../contracts/measurement';
import type {CadViewportPick} from '../../contracts/render';
import {getFusionMeasureHost} from '../fusion/FusionMeasureState';
import {entityLabel} from '../fusion/FusionMeasureView';
import type {Inspector} from './inspectionLabels';
import {Result} from './SketchInspection';

function usePair<T>(pick:T|null|undefined,pair:boolean){
  const [values,set]=useState<T[]>([]);
  useEffect(()=>{
    if(!pick)return;
    set(list=>{
      if(list.at(-1)===pick)return list;
      return pair&&list.length===1?[list[0],pick]:[pick];
    });
  },[pick,pair]);
  return [values,set] as const;
}

export function MeasureCurves({id,part,sketch,selected}:{
  id:Inspector;part:CadPartDocument;sketch:CadSketch;selected:string|null;
}){
  const pair=id!=='sketch.measureCurve'&&id!=='part.objectInfo';
  const [list,set]=usePair(selected,pair);
  const items=list.map(key=>sketch.entities.find(e=>e.id===key)).filter((e):e is CadSketchEntity=>!!e);
  const mm=mmPerUnit[part.units];
  function metrics(){
    if(!items.length||pair&&items.length<2)return <p>Укажите {pair?'две кривые':'кривую'} в эскизе или выберите из списка.</p>;
    const [a,b]=items;
    if(id==='part.checkContinuity'||id==='part.checkTangency'){
      const [joint]=sketchJoint(a,b);
      if(!joint)return <p role="alert">Для проверки стыка выберите отрезки или дуги.</p>;
      const smooth=id==='part.checkTangency';
      return <>
        <Result name="gap" value={joint.distance*mm} label="Зазор между концами" unit="мм"/>
        {smooth&&<Result name="angle" value={joint.angle} label="Излом" unit="°"/>}
        <p>{joint.distance*mm>1e-6?'Обнаружен разрыв':!smooth?'Непрерывное соединение':
          joint.angle>1e-4?'Нарушена касательность':'Гладкое соединение'}</p>
      </>;
    }
    const result=measureSketchEntities({...part,sketches:[sketch]},{
      kind:'sketch-entities',sketchId:sketch.id,entityIds:items.map(item=>item.id),
    });
    if(result.pair)return <>
      <Result name="distance" label="Минимум" value={result.pair.minDistance*mm} unit="мм"/>
      {result.pair.angleDegrees!=null&&<Result name="angle" value={result.pair.angleDegrees} label="Угол между прямыми" unit="°"/>}
      {id==='part.measureDeviation'&&<>
        <Result name="deviation" label="Взаимное отклонение ≈" value={sketchDeviation(a,b)*mm} unit="мм"/>
        <p>Оценка по 257 точкам на каждой кривой.</p>
      </>}
    </>;
    const e=result.entities[0];
    return <>
      <Result name="length" value={(e.length??e.arcLength??e.circumference!)*mm} label="Длина" unit="мм"/>
      {e.radius!=null&&<Result name="radius" value={e.radius*mm} label="Радиус" unit="мм"/>}
      {e.sweepDegrees!=null&&<Result name="sweep" value={e.sweepDegrees} label="Угол дуги" unit="°"/>}
      {e.area!=null&&<Result name="area" value={e.area*mm**2} label="Площадь" unit="мм²"/>}
      {id==='part.objectInfo'&&[e.start,e.end,e.center].map((p,i)=>p&&
        <p key={i}>{['Начало','Конец','Центр'][i]} ({p.map(x=>+(x*mm).toFixed(4)).join(' · ')}) мм</p>)}
    </>;
  }
  let body;
  try{body=metrics();}catch(e){body=<p role="alert">{e instanceof Error?e.message:'Невозможно выполнить измерение'}</p>;}
  return <>
    {[0,1].slice(0,pair?2:1).map(i=><select key={i} value={list[i]??''} aria-label={'Кривая '+(i+1)}
      disabled={i>0&&!list[0]} onChange={e=>{
        const next=[...list];next[i]=e.currentTarget.value;set(next);
      }}>
      <option disabled value="">Кривая {i+1}</option>
      {sketch.entities.map(entity=><option key={entity.id} value={entity.id} disabled={list[1-i]===entity.id}>
        {entityLabel(sketch,entity.id)}</option>)}
    </select>)}
    {body}
  </>;
}

type Taken=CadSolidEdgeResult|CadSolidFaceResult;
function AxisAngle({a,b}:{a:Taken;b:Taken}){
  const av=a.signature.axis,bv=b.signature.axis;
  if(!av||!bv)return <p>У выбранной поверхности нет постоянного направления.</p>;
  const dot=av.reduce((sum,v,i)=>sum+v*bv[i],0)/(Math.hypot(...av)*Math.hypot(...bv));
  const angle=Math.acos(Math.min(1,Math.abs(dot)))*180/Math.PI;
  const plane=(s:Taken)=>s.kind==='solid-face'&&s.surf==='plane';
  return <Result name="angle" label={plane(a)&&plane(b)?'Угол между плоскостями':
    plane(a)||plane(b)?'Угол оси с плоскостью':'Угол между осями'} value={plane(a)!==plane(b)?90-angle:angle} unit="°"/>;
}
export function MeasureSolids({part,selected,pair}:{
  part:CadPartDocument;selected?:CadViewportPick|null;pair:boolean;
}){
  const [picks,set]=usePair(selected,pair);
  const [data,show]=useState<{forPicks:typeof picks;result?:Taken[];error?:string}>();
  const items=data?.forPicks===picks?data:undefined;
  const mm=mmPerUnit[part.units];
  useEffect(()=>{
    const host=getFusionMeasureHost();
    if(!host||!picks.length||host.app.getDocument()!==part)return;
    let live=true;
    async function read(){
      const result:Taken[]=[];
      for(const pick of picks){
        if(!live)return;
        const item=await host!.adapter.measure(part,{kind:pick.kind==='edge'?'solid-edge':'solid-face',point:pick.point});
        if(item.kind==='solid-edge'||item.kind==='solid-face')result.push(item);
      }
      if(live)show({forPicks:picks,result});
    }
    void read().catch(e=>{if(live)show({forPicks:picks,error:e.message});});
    return ()=>{live=false;};
  },[picks,part]);
  return <>
    <p>{pair?'Укажите две точки на гранях или рёбрах.':'Укажите грань или ребро модели.'}</p>
    {picks.map((p,i)=><p key={i}>{p.kind==='edge'?'Ребро':'Грань'} ({p.point.map(x=>+(x*mm).toFixed(3)).join(' · ')}) мм</p>)}
    {picks.length===2&&<Result name="distance" label="Между точками"
      value={mm*Math.hypot(...picks[0].point.map((x,i)=>x-picks[1].point[i]))} unit="мм"/>}
    {picks.length>0&&!items&&<p>Измерение…</p>}
    {items?.error&&<p role="alert">{items.error}</p>}
    {items?.result?.length===2&&<AxisAngle a={items.result[0]} b={items.result[1]}/>}
    {items?.result?.map((e,i)=><React.Fragment key={i}>
      {e.kind==='solid-edge'?<Result name="length" value={e.length*mm} label="Длина ребра" unit="мм"/>:
        <Result name="area" value={e.area*mm**2} label="Площадь грани" unit="мм²"/>}
      {e.signature.radius!=null&&<Result name="radius" value={e.signature.radius*mm} label="Радиус" unit="мм"/>}
    </React.Fragment>)}
    {picks.length>0&&<button type="button" className="k-check-row" onClick={()=>set([])}>Очистить выбор измерения</button>}
  </>;
}
