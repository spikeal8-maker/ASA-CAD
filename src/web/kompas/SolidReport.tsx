import {useEffect,useRef,useState} from 'react';
import {mmPerUnit} from '../../application/drawingViews';
import type {CadPartDocument} from '../../contracts/document';
import type {CollisionReport,SurfaceReport} from '../../contracts/measurement';
import {getFusionMeasureHost} from '../fusion/FusionMeasureState';
import type {SurfaceId} from './inspectionLabels';
import {surfaceView} from './surfaceView';

type Options={axis?:boolean;slider?:[string,number,number,number,number];hint:string};
function Surface({id,r,mm}:{id:SurfaceId;r:SurfaceReport;mm:number}){
  const max=r.curvature.reduce((a,b)=>Math.max(a,b),0);
  const minimum=max?mm/max:0;
  const settings:Record<SurfaceId,Options>={
    'part.analysis.comb':{slider:['Высота',.01,.8,.01,.28],hint:'Длина нормалей пропорциональна наибольшей по модулю главной кривизне в узлах поверхности.'},
    'part.analysis.curvature':{slider:['Контраст',.1,5,.1,1],hint:'Синий — плоские участки, красный — высокая кривизна.'},
    'part.analysis.draft':{axis:true,slider:['Допуск, °',0,45,.5,2],hint:'Зелёный — положительный уклон, красный — отрицательный, жёлтый — в пределах допуска.'},
    'part.analysis.reflection':{slider:['Наклон света, °',0,360,1,25],hint:'Вращайте деталь для проверки плавности отражений.'},
    'part.analysis.iso':{slider:['Делений U и V',2,48,1,8],hint:'Параметрические линии каждой грани по значениям U и V.'},
    'part.analysis.zebra':{slider:['Полосы',2,40,1,10],hint:'Проверьте непрерывность полос отражённого света на стыках граней.'},
    'part.analysis.access':{axis:true,hint:'Зелёный — доступ по оси, красный — препятствие или обратная сторона. Оценка по центрам треугольников, без учёта диаметра инструмента.'},
    'part.analysis.radius':{slider:['Порог, мм',0,Math.max(1,minimum*4),Math.max(.0001,minimum/100),minimum],hint:'Радиус не больше порога выделен красным.'},
  };
  const {axis,slider,hint}=settings[id];
  const [amount,change]=useState(slider?.[4]??1);
  const [direction,choose]=useState(2);
  const [error,warn]=useState('');
  const canvas=useRef<HTMLCanvasElement>(null);
  const view=useRef<ReturnType<typeof surfaceView>|null>(null);
  const value=id==='part.analysis.radius'?amount/mm:id==='part.analysis.reflection'?amount*Math.PI/180:amount;
  const latest=useRef({value,direction});
  useEffect(()=>{
    latest.current={value,direction};
    view.current?.update(value,direction);
  },[value,direction]);
  useEffect(()=>{
    let live=true;
    import('three').then(three=>{
      if(!canvas.current||!live)return;
      const visual=surfaceView(three,canvas.current,r,id,max);
      view.current=visual;
      visual.update(latest.current.value,latest.current.direction);
      canvas.current.dataset.inspected=id;
    }).catch(e=>{if(live)warn(e.message||'Ошибка отображения');});
    return ()=>{live=false;view.current?.dispose();view.current=null;};
  },[id,r,max]);
  return <>
    <canvas ref={canvas} aria-label="Вращение модели"/>
    {error&&<p role="alert">{error}</p>}
    {slider&&<label className="surface-control">{slider[0]}
      <input type="range" min={slider[1]} max={slider[2]} step={slider[3]} value={amount}
        onChange={e=>change(e.currentTarget.valueAsNumber)}/><output>{+amount.toPrecision(5)}</output>
    </label>}
    {axis&&<label className="surface-control">Направление<select value={direction} onChange={e=>choose(Number(e.target.value))}>
      {['+X','+Y','+Z','−X','−Y','−Z'].map((n,i)=><option value={i} key={n}>{n}</option>)}
    </select></label>}
    <p>{hint}</p>
    {['part.analysis.comb','part.analysis.curvature','part.analysis.radius'].includes(id)&&<p>
      По узлам граней {max?<strong data-min-radius={minimum}>κ до {+(max/mm).toPrecision(5)} мм⁻¹ · R от {+minimum.toPrecision(5)} мм</strong>:'кривизна равна нулю.'}
      {!!r.singular&&' Исключено вырожденных точек — '+r.singular}
    </p>}
  </>;
}

function Pairs({result,mm}:{result:CollisionReport;mm:number}){
  return <>
    <p role="status">Тел — {result.solids}. Пересечений — {result.pairs.length}.</p>
    <p>Проверены все тела детали, включая скрытые. Касание без общего объёма не учитывается.</p>
    {result.pairs.map(({a,b,volume,center})=><p key={a+'-'+b}>
      Тела {a} и {b} · <strong data-volume={volume*mm**3}>{+(volume*mm**3).toPrecision(7)} мм³</strong>
      {center&&<><br/>Центр XYZ · {center.map(v=>+(v*mm).toPrecision(5)).join(' · ')} мм</>}
    </p>)}
  </>;
}
export function SolidReport({id,part}:{id:SurfaceId|'part.interference';part:Readonly<CadPartDocument>}){
  const [result,set]=useState<{surface?:SurfaceReport;collisions?:CollisionReport}>();
  const [error,warn]=useState('');
  useEffect(()=>{
    const host=getFusionMeasureHost();
    if(!host){warn('Откройте деталь');return;}
    let live=true;
    const inspect=id==='part.interference'?'interference':'surface';
    host.adapter.measure(part,{kind:'model-summary',inspect}).then(v=>{
      if(v.kind!=='model-summary'||!(v.surface||v.collisions))throw Error('Нет данных для анализа');
      if(live)set(v);
    }).catch(e=>{if(live)warn(e.message||'Не удалось проверить модель.');});
    return ()=>{live=false;};
  },[id,part]);
  const mm=mmPerUnit[part.units];
  if(error)return <p role="alert">{error}</p>;
  if(result?.collisions)return <Pairs result={result.collisions} mm={mm}/>;
  if(result?.surface&&id!=='part.interference')return <Surface r={result.surface} id={id} mm={mm}/>;
  return <p role="status">Вычисление…</p>;
}
