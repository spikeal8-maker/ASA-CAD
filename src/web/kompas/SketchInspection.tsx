import React, {useMemo,useState} from 'react';
import {profileMass,revolutionMass} from '../../application/ProfileMass';
import {dimensionActual,inspectOverlaps} from '../../application/SketchInspection';
import type {CadSketch,CadPartDocument,CadConstraint,CadDimension} from '../../contracts/document';
import {mmPerUnit} from '../../application/drawingViews';
import {entityLabel} from '../fusion/FusionMeasureView';
import {dimensionLabel} from '../SketchDimensionPresentation';
import type {Inspector} from './inspectionLabels';

const constraintNames:Record<CadConstraint['type'],string>={
  fixed:'Фиксация',coincident:'Совпадение',horizontal:'Горизонтальность',vertical:'Вертикальность',
  parallel:'Параллельность',perpendicular:'Перпендикулярность',tangent:'Касание',
  concentric:'Концентричность',equal:'Равенство',symmetric:'Симметрия',pointOnCurve:'Точка на кривой',
};
const format=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:5});
export function Result({name,value,unit='',label}:{name:string;value:number;unit?:string;label:string}){
  return <div className="k-metric" data-measure={name} data-value={value}>
    <span>{label}</span><strong>{format.format(value)} {unit}</strong>
  </div>;
}

function Profile({sketch,mm,revolve}:{sketch:CadSketch;mm:number;revolve:boolean}){
  const [offset,setOffset]=useState('0'), [axis,setAxis]=useState<'X'|'Y'>('X');
  const [density,setDensity]=useState('');
  const p=useMemo(()=>{
    try{return profileMass(sketch);}
    catch(e){return e instanceof Error?e.message:'Нужен замкнутый профиль.';}
  },[sketch]);
  if(typeof p==='string')return <p role="alert">{p}</p>;
  let v;
  try{v=revolutionMass(p,axis,offset.trim()?Number(offset.replace(',','.'))/mm:NaN);}
  catch(e){v=e instanceof Error?e.message:'Проверьте ось вращения.';}
  const weight=typeof v==='string'?NaN:v.volume*mm**3*Number(density.replace(',','.'))/1000;
  const centroid=revolve?v:p;
  return <>
    <p>Локальные координаты эскиза</p>
    <Result name="profile-area" label="Площадь" value={p.area*mm**2} unit="мм²"/>
    <Result name="perimeter" label="Периметр с отверстиями" value={p.perimeter*mm} unit="мм"/>
    {revolve&&<>
      <label className="k-metric">Ось вращения
        <select value={axis} onChange={e=>setAxis(e.currentTarget.value as 'X'|'Y')}>
          <option value="X">Вдоль X</option><option value="Y">Вдоль Y</option>
        </select>
      </label>
      <label className="k-metric">{axis==='X'?'Y':'X'} оси, мм
        <input inputMode="decimal" value={offset} onChange={e=>setOffset(e.target.value)}/>
      </label>
    </>}
    {typeof centroid==='string'?<p role="alert">{centroid}</p>:<>
      <Result name="center-x" label="Центр масс X" value={centroid.x*mm} unit="мм"/>
      <Result name="center-y" label="Центр масс Y" value={centroid.y*mm} unit="мм"/>
      {revolve&&typeof v!=='string'?<>
        <Result name="volume" label="Объём за полный оборот" value={v.volume*mm**3} unit="мм³"/>
        <label className="k-metric">Плотность, г/см³
          <input value={density} inputMode="decimal" onChange={e=>setDensity(e.target.value)} />
        </label>
        {Number.isFinite(weight)&&weight>0?<Result name="mass" label="Масса" value={weight} unit="г"/>:
          density&&<p role="alert">Укажите положительную плотность.</p>}
      </>:<>
        <p>Моменты инерции относительно центральных осей</p>
        <Result name="ix" label="Ix" value={p.ix*mm**4} unit="мм⁴"/>
        <Result name="iy" label="Iy" value={p.iy*mm**4} unit="мм⁴"/>
      </>}
    </>}
  </>;
}

type Props={
  id:Inspector;part:CadPartDocument;sketch:CadSketch;
  select(id:CadSketch['entities'][number]['id']):void;
  dimension(id:CadDimension['id']):void;
};
export function SketchInspection({id,part,sketch,select,dimension}:Props){
  const mm=mmPerUnit[part.units];
  if(id==='sketch.measureProfile'||id==='sketch.measureRevolution')
    return <Profile sketch={sketch} mm={mm} revolve={id==='sketch.measureRevolution'}/>;
  const group=(ids:readonly string[])=>ids.map(entity=>entityLabel(sketch,entity)).join(', ');
  if(id==='sketch.showConstraints'){
    const constraints=part.constraints.filter(c=>sketch.constraintIds.includes(c.id));
    return constraints.length?<>
      <p>Нажмите ограничение, чтобы выделить первый элемент.</p>
      {constraints.map(c=><button type="button" className="k-check-row" key={c.id}
        onClick={()=>select(c.entityIds[0])}>{constraintNames[c.type]} · {group(c.entityIds)}</button>)}
    </>:<p>В этом эскизе нет ограничений.</p>;
  }
  if(id==='sketch.checkPositions'){
    const list=part.constructions??[];
    const tags=list.filter(c=>c.tool==='position').map(c=>c.values[2].trim());
    const rows=list.filter(c=>c.tool==='table').flatMap(c=>c.values[1].split('\n').map(l=>l.split('|').map(v=>v.trim())))
      .map(row=>row[0]).filter(v=>v&&!/^(поз(иция)?\.?|№)$/i.test(v));
    return <><p>Обозначения модели и первый столбец таблиц, включая скрытые.</p>
      {!tags.length&&!rows.length&&<p>Нет обозначений и строк таблицы.</p>}
      {[...new Set([...tags,...rows])].map(t=>{
        const linked=rows.filter(s=>s===t).length;
        return <p key={t}>{t} · {!tags.includes(t)?'нет выноски':!linked?'нет строки в таблице':linked>1?'повтор в таблице':'связь найдена'}</p>;
      })}</>;
  }
  if(id==='sketch.checkOverlap'){
    const hits=inspectOverlaps(sketch);
    return hits.length?<>
      <p>Наложений — {hits.length===100?'не менее ':''}{hits.length}</p>
      {hits.map(([a,b])=><button type="button" key={a+'-'+b} className="k-check-row"
        onClick={()=>select(sketch.entities[a].id)}>{group([sketch.entities[a].id,sketch.entities[b].id])}</button>)}
    </>:<p>Наложений отрезков, дуг и окружностей нет.</p>;
  }
  const dimensions=part.dimensions.filter(d=>sketch.dimensionIds.includes(d.id));
  const check=id==='sketch.checkDimensions';
  const drivers=new Set<string>();
  if(!dimensions.length)return <p>В этом эскизе нет размеров.</p>;
  return <>{dimensions.map(d=>{
    const unit=d.type==='angular'?'°':' мм';
    const scale=d.type==='angular'?1:mm;
    const value=dimensionActual(sketch,d);
    const key=d.type+':'+[...d.entityIds].sort().join('/');
    const repeated=d.driving&&drivers.has(key);
    if(d.driving)drivers.add(key);
    const result=repeated?'Повторное задание':value===undefined?'Не удалось измерить':
      Math.abs(value-d.value)<1e-5?'Соответствует':'Измерено '+format.format(value*scale)+unit;
    return <button type="button" key={d.id} className="k-check-row" disabled={!d.driving}
      onClick={()=>dimension(d.id)}>
      {dimensionLabel(d.name,d.type)} · {format.format(d.value*scale)}{unit}
      <small>{group(d.entityIds)}{!d.driving?' · справочный':''}</small>
      {check&&<small>{result}</small>}
    </button>;
  })}</>;
}
