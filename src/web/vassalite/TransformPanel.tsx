import { useState } from 'react';
import { bounds, pivot } from './arrange';
import type { Objects } from './useObjects';

const axes=['x','y','z'] as const;
const anchors=[['Лево','Центр','Право'],['Перед','Центр','Зад'],['Низ','Центр','Верх']];
export function TransformPanel({o}:{o:Objects}){
  const {chosen,page,tab}=o;
  const size=bounds(chosen,o.exact),at=pivot(chosen,o.exact);
  const [scale,setScale]=useState('100');
  const [circle,setCircle]=useState(false);
  const [name,rename]=useState(o.one?.name??'');
  const [values,update]=useState({x:at.x,y:at.y,z:at.z,angle:0,count:8,dx:10,dy:0,dz:0,cx:0,cy:0});
  function field(key:keyof typeof values,label:string){
    const count=key==='count';
    return <label>{label}<input aria-label={label} type="number" required min={count?2:-100000}
      max={count?64:100000} step={count?1:'any'} value={Number.isFinite(values[key])?values[key]:''}
      onChange={e=>update({...values,[key]:e.target.valueAsNumber})}/></label>;
  }
  return <>
    <div className="a3-row a3-tabs">
      <button onClick={()=>tab('move')} aria-pressed={page==='move'}>Положение</button>
      <button onClick={()=>tab('align')} disabled={chosen.length<2} aria-pressed={page==='align'}>Равнять</button>
      <button onClick={()=>tab('array')} aria-pressed={page==='array'}>Массив</button>
    </div>
    {page==='align'?<>
      <p>По общей рамке выделенных объектов</p>
      {axes.map((axis,k)=><div className="a3-row" key={k}><b>{axis.toUpperCase()}</b>
        {anchors[k].map((label,index)=><button key={index} aria-label={'Выровнять '+axis.toUpperCase()+' · '+label}
          onClick={()=>o.align(axis,index)}>{label}</button>)}</div>)}
    </>:page==='array'?<form onSubmit={e=>{
      e.preventDefault();
      o.array(values.count,{x:values.dx,y:values.dy,z:values.dz},circle?{x:values.cx,y:values.cy}:undefined);
    }}>
      <div className="a3-row">
        <button type="button" aria-pressed={!circle} onClick={()=>setCircle(false)}>Линейный</button>
        <button type="button" aria-pressed={circle} onClick={()=>setCircle(true)}>По кругу</button>
      </div>
      <div className="a3-fields">
        {field('count','Всего фигур')}
        {circle?<>{field('cx','Ось X')}{field('cy','Ось Y')}</>:
          <>{field('dx','Шаг X')}{field('dy','Шаг Y')}{field('dz','Шаг Z')}</>}
      </div>
      <div className="a3-row"><button type="submit">Построить массив</button></div>
    </form>:<>
      <div className="a3-measure">{axes.map(k=>+(size[k][1]-size[k][0]).toFixed(2)).join(' × ')} мм</div>
      <form key={JSON.stringify(at)} onSubmit={e=>{
        e.preventDefault();
        o.move({x:values.x-at.x,y:values.y-at.y,z:values.z-at.z},values.angle);
        update({...values,angle:0});
      }}>
        <div className="a3-fields">{field('x','Позиция X')}{field('y','Позиция Y')}{field('z','Основание Z')}{field('angle','Повернуть на, °')}</div>
        <div className="a3-row"><button type="submit">Переместить</button>
          <button type="button" onClick={o.drop}>На пол</button></div>
      </form>
      <div className="a3-row">
        <button type="button" onClick={()=>o.resize(1,'x')}>Отразить X</button>
        <button type="button" onClick={()=>o.resize(1,'y')}>Отразить Y</button>
      </div>
      <form className="a3-row" onSubmit={e=>{e.preventDefault();o.resize(Number(scale)/100);setScale('100');}}>
        <input type="number" min=".1" max="10000" step="any" required aria-label="Масштаб, %"
          value={scale} onChange={e=>setScale(e.target.value)}/>%
        <button type="submit">Масштабировать</button>
      </form>
      {o.one&&<form className="a3-row" onSubmit={e=>{e.preventDefault();o.rename(name);}}>
        <input aria-label="Название выделения" maxLength={80} required value={name} onChange={e=>rename(e.target.value)}/>
        <button type="submit">Назвать</button>
      </form>}
    </>}
  </>;
}
