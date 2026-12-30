import { useMemo,useState } from 'react';
import {objectsOf,type Collection} from '../../contracts/objects';
import {guideOf} from '../../contracts/patternGuide';
import {identity,minus,type Pattern} from '../../contracts/spatial';
import type { Objects } from './useObjects';
import {PatternCoordinates} from '../PatternCoordinates';
import {usePathDraft} from '../PathControls';
import {routeChoices} from '../pathModel';
import {PathPicker,sourcePaths,type PathInput} from '../PathPicker';
import {usePathPart} from '../usePathPart';

export function PatternEditor({o,group}:{o:Objects;group?:Collection}){
  const [route,choose]=useState(false);
  if(group?.pattern&&(group.pattern.kind==='positions'||group.pattern.templateId))
    return <PositionEditor key={group.id} o={o} group={group}/>;
  if(route&&!group)return <RouteEditor o={o} back={()=>choose(false)}/>;
  return <>
    {!group&&<div className="a3-row"><button type="button" onClick={()=>choose(true)}>По траектории</button></div>}
    <BasicPatternEditor key={group?.id} o={o} group={group}/>
  </>;
}

function RouteEditor({o,back}:{o:Objects;back():void}){
  const part=usePathPart(o.doc,'new');
  const curves=useMemo(()=>routeChoices(part),[part]);
  const paths=useMemo(()=>[...curves.map(p=>({...p,meshId:'',segment:-1})),...sourcePaths(part)],[curves,part]);
  const [v,set]=useState<PathInput>({reverse:false,count:3});
  const path=v.path??paths[0];
  const points=path&&(v.reverse?[...path.points].reverse():path.points);
  const guide=path&&guideOf(objectsOf(part)?.find(c=>c.id===path.meshId),points,'circle' in path?path.circle:undefined);
  return <form className="a3-pattern" onSubmit={e=>{
    e.preventDefault();
    if(path)o.array({kind:'positions',layout:'path',stride:o.chosen.length,count:v.count,spacing:v.spacing,
      offsets:points.slice(1).map(p=>minus(p,points[0])),guide,
      route:path.piece?{pieces:[path.piece,...v.tail??[]],reverse:v.reverse}:undefined},v.linked!==false,undefined,[],part);
  }}>
    <PathPicker value={{...v,path}} paths={paths} curves={curves} guide={!!guide} update={patch=>set({...v,...patch})}/>
    <div className="a3-row"><button type="button" onClick={back}>Назад</button>
      <button type="submit" disabled={!path}>Построить массив</button></div>
  </form>;
}

function PositionEditor({o,group}:{o:Objects;group:Collection}){
  const [value,set]=useState(group.pattern!);
  const draft=usePathDraft(o.doc);
  return <form className="a3-pattern" onSubmit={e=>{e.preventDefault();o.array(value,true,group.id,draft.edits,draft.part);}}>
    <PatternCoordinates value={value} change={set} draft={draft}/>
    <div className="a3-row">
      {!value.templateId&&<button type="submit">Обновить массив</button>}
      {group===o.one&&<button type="button" onClick={o.detach}>Разорвать связь копий</button>}
    </div>
  </form>;
}

function BasicPatternEditor({o,group}:{o:Objects;group?:Collection}){
  const current=group?.pattern;
  const linear=current?.kind==='linear'?current.step:[10,0,0];
  const ring=current?.kind==='circular'?current:undefined;
  const origin=ring?.origin??[0,0,0];
  const [circle,setCircle]=useState(!!ring);
  const [axis,setAxis]=useState(ring?identity.findIndex(v=>v.every((n,k)=>n===ring.axis[k])):2);
  const [linked,link]=useState(true);
  const [v,set]=useState({count:current?.count??group?.children.length??8,
    dx:linear[0],dy:linear[1],dz:linear[2],cx:origin[0],cy:origin[1],cz:origin[2],
    angle:ring?.even?0:ring?.angle??0});
  function field(k:keyof typeof v,title:string){
    return <label>{title}<input type="number" aria-label={title} step={k==='count'?1:'any'}
      min={k==='count'?2:-100000} max={k==='count'?64:100000} required
      value={Number.isFinite(v[k])?v[k]:''} onChange={e=>set({...v,[k]:e.target.valueAsNumber})}/></label>;
  }
  return <form className="a3-pattern" onSubmit={e=>{
    e.preventDefault();
    const base={count:v.count,stride:current?.stride??(group?1:o.chosen.length)};
    const p:Pattern=circle?{...base,kind:'circular',origin:[v.cx,v.cy,v.cz],axis:axis<0?ring!.axis:identity[axis],even:!v.angle,angle:v.angle||360/v.count}:
      {...base,kind:'linear',step:[v.dx,v.dy,v.dz]};
    o.array(p,linked,group?.id);
  }}>
    <div className="a3-row">
      <button type="button" aria-pressed={!circle} onClick={()=>setCircle(false)}>Линейный</button>
      <button type="button" aria-pressed={circle} onClick={()=>setCircle(true)}>По кругу</button>
    </div>
    <div className="a3-fields">
      {field('count','Всего фигур')}
      {circle?<>{field('cx','Ось X')}{field('cy','Ось Y')}{field('cz','Ось Z')}{field('angle','Шаг, °')}</>:
        <>{field('dx','Шаг X')}{field('dy','Шаг Y')}{field('dz','Шаг Z')}</>}
    </div>
    {circle&&<div className="a3-row">Вокруг
      {['X','Y','Z'].map((v,i)=><button key={v} type="button" aria-pressed={axis===i}
        aria-label={'Вокруг оси '+v} onClick={()=>setAxis(i)}>{v}</button>)}
      {ring&&!identity.some(v=>v.every((n,k)=>n===ring.axis[k]))&&<button type="button" aria-pressed={axis<0}
        onClick={()=>setAxis(-1)}>Исходная</button>}
    </div>}
    {circle&&<small>Шаг 0° распределяет фигуры равномерно по кругу.</small>}
    {!group&&<label className="a3-linked"><input type="checkbox" checked={linked} onChange={e=>link(e.target.checked)}/>Связанные копии</label>}
    {group&&!current&&<p>Первая фигура станет образцом. Остальные заменятся её копиями.</p>}
    <div className="a3-row"><button type="submit">{current?'Обновить массив':group?'Связать по первой фигуре':'Построить массив'}</button></div>
    {current&&group===o.one&&<div className="a3-row"><button type="button" onClick={o.detach}>Разорвать связь</button></div>}
  </form>;
}

export function TurnControls({o}:{o:Objects}){
  const [angles,set]=useState(['0','0','0']);
  return <form onSubmit={e=>{
    e.preventDefault();
    o.rotate(+angles[0],+angles[1],+angles[2]);set(['0','0','0']);
  }}>
    <div className="a3-fields a3-turn">{angles.map((v,i)=><label key={i}>{'XYZ'[i]} °
      <input aria-label={'Поворот '+ 'XYZ'[i]+', °'} type="number" step="any" value={v} required
        min="-36000" max="36000" onChange={e=>set(angles.map((a,k)=>i===k?e.target.value:a))}/>
    </label>)}</div>
    <div className="a3-row"><button type="submit">Повернуть вокруг центра</button></div>
  </form>;
}
