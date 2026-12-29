import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { projectionBox } from '../../application/ProjectionRefresh';
import { projectSketch } from '../../application/SketchProjection';
import { projectedCurves } from '../../application/ProjectedCurves';
import { projectPointToSketchEntity } from '../../application/SketchCurveGeometry';
import type { CadSketchEntityId } from '../../contracts/ids';
import type { CadPoint2 as P } from '../../contracts/sketch';
import { useCameraPresentation } from '../fusion/sketchLayerPresentation';
import { sketchLocalPerPixel } from '../fusion/sketchVisualGeometry';
import type { ShapeInput, SketchProjection } from '../../contracts/sketchShapes';
import { SketchInteractionSurface } from '../viewport/SketchInteractionSurface';
import type { ShapeTool } from './ShapeTool';
import { Ghost } from './ShapeGhost';
import { titleFor } from './ShapeForm';
import type { Props } from './ShapeLayer';

type Active=Props & { mode:SketchProjection;tool:ShapeTool;model:NonNullable<Props['model']> };
const message=(reason:unknown)=>reason instanceof Error?reason.message:String(reason);

export function ProjectionLayer({mode,model,tool,frame,viewportState,onViewportStateChange}:Active) {
  const [index,choose]=useState(-1),[option,setOption]=useState(false);
  const [construction,setConstruction]=useState(true);
  const [linked,link]=useState(true);
  const [picked,select]=useState<number[]>([]);
  const ref=useRef<HTMLElement>(null);
  const camera=useCameraPresentation();
  const px=sketchLocalPerPixel(camera,frame.width/Math.min(ref.current?.parentElement?.clientWidth||700,ref.current?.parentElement?.clientHeight||700));
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  const lock=useRef(false);
  const body=tool.source?.body,plane=tool.source?.plane;
  const {sketchId}=model;
  const plan=useMemo(()=>{
    try{
      if(!body||!plane)throw Error('Для проецирования нужно построенное тело');
      const outlines=projectSketch(mode,body,plane,index,option);
      if(!outlines.length)throw Error('Нет рёбер в выбранной плоскости');
      const payload:ShapeInput={mode,sketchId,outlines,construction,points:[]};
      const edges=projectedCurves(payload,body,plane,index);
      return {edges,payload};
    }catch(reason){return {warning:message(reason)};}
  },[body,plane,index,option,construction,mode,sketchId]);
  const selected=plan.edges?.filter((_,i)=>!picked.length||picked.includes(i));
  const chooseEdge=(point:P)=>{
    let best=-1,nearest=px*12;
    plan.edges?.forEach((e,i)=>{
      const hit=projectPointToSketchEntity({...e,id:String(i) as CadSketchEntityId},point);
      if(!hit)return;
      const delta=hit.distance;
      if(delta<nearest){nearest=delta;best=i;}
    });
    if(best<0){setError('Нажмите на ребро проекции');return;}
    setError('');
    select(ids=>ids.includes(best)?ids.filter(i=>i!==best):[...ids,best]);
  };
  const detach=async(detachProjection:string)=>{
    if(lock.current)return;
    try{
      lock.current=true;setBusy(true);
      await tool.commit({mode,sketchId,points:[],detachProjection});
    }catch(reason){setError(message(reason));}
    finally{lock.current=false;setBusy(false);}
  };
  const commit=async()=>{
    if(!plan.payload||lock.current)return;
    try{
      lock.current=true;setBusy(true);
      if(linked&&!tool.owner)throw Error('Источник проекции не найден');
      const projection=linked?{owner:tool.owner!,analytic:true,option,subset:!!picked.length,
        box:projectionBox(plan.payload.outlines!),...index>=0?{mesh:body!.meshes[index].meshId}:{}}:undefined;
      await tool.commit({...plan.payload,outlines:undefined,projectedCurves:selected,projection});
    }
    catch(reason){setError(message(reason));}
    finally{lock.current=false;setBusy(false);}
  };
  useLayoutEffect(()=>{tool.confirm.current=commit;return()=>{tool.confirm.current=undefined;};});
  const axis=mode==='sketch.spun';
  return <>
    <SketchInteractionSurface {...{frame,viewportState,onViewportStateChange}} active committing={busy}
      tool={mode} ariaLabel={titleFor(mode)} onPoint={chooseEdge}>
      {!!picked.length&&plan.edges&&<Ghost edges={plan.edges} stroke="#8da3b0"/>}
      {selected&&<Ghost edges={selected}/>}
    </SketchInteractionSurface>
    <section ref={ref} className="shape-entry change-entry" data-shape={mode} aria-label={titleFor(mode)}>
      <header><strong>{titleFor(mode)}</strong>
        <button type="button" disabled={!plan.payload||busy} onClick={()=>void commit()}>ОК</button>
        <button type="button" aria-label="Отменить построение" disabled={busy} onClick={tool.cancel}>×</button>
      </header>
      <div>
        <select aria-label="Тело" value={index} onChange={e=>{setError('');select([]);choose(Number(e.target.value));}}>
          <option value={-1}>Все тела</option>
          {body?.meshes.map((_,i)=><option key={i} value={i}>Тело {i+1}</option>)}
        </select>
        <label><input type="checkbox" checked={construction}
          onChange={e=>{setError('');setConstruction(e.target.checked);}}/>Вспомогательные</label>
      </div>
      {(mode==='sketch.project'||axis)&&<div>
        <label><input type="checkbox" checked={option}
          onChange={e=>{setError('');select([]);setOption(e.target.checked);}}/>{axis?'Вокруг X вместо Y':'Включить невидимые рёбра'}</label>
      </div>}
      <div>
        <small>{picked.length?'Выбрано рёбер '+picked.length:'Все рёбра или укажите на поле'}</small>
        {!!picked.length&&<button type="button" onClick={()=>{select([]);setError('');}}>Все</button>}
      </div>
      <div>
        <label><input type="checkbox" checked={linked} onChange={e=>{setError('');link(e.target.checked);}}/>Связать с моделью</label>
        <small>Рёбер {selected?.length??0}</small>
      </div>
      {tool.projections.filter(p=>p.mode===mode).map((p,i)=><div key={p.id}>
        <small>Проекция {i+1} · {p.outputs.length} рёбер</small>
        <button type="button" disabled={busy} onClick={()=>void detach(p.id)}>Разорвать связь</button>
      </div>)}
      {(error||plan.warning)&&<span role="alert">{error||plan.warning}</span>}
    </section>
  </>;
}
