import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { facesOf, onSketch, surfacePaths } from '../../application/SketchSurfaceCurves';
import { nearestSketchEntity } from '../../application/SketchCurveGeometry';
import type { SurfaceMode } from '../../contracts/sketchShapes';
import type { CadPoint2 as P, CadSketchEntity as Entity } from '../../contracts/sketch';
import type { CadPoint3 as V } from '../../contracts/sketchWorkplane';
import { planeFramePoint } from '../../contracts/sketchWorkplane';
import { add,dot,scale,sub } from '../../contracts/construction/geometry';
import { SketchInteractionSurface } from '../viewport/SketchInteractionSurface';
import { useCameraPresentation } from '../fusion/sketchLayerPresentation';
import { sketchLocalPerPixel } from '../fusion/sketchVisualGeometry';
import type { ShapeTool } from './ShapeTool';
import { Ghost } from './ShapeGhost';
import { titleFor } from './ShapeForm';
import type { Props } from './ShapeLayer';

type Active=Props & {mode:SurfaceMode;tool:ShapeTool;model:NonNullable<Props['model']>};
const names={line:'Отрезок',arc:'Дуга',circle:'Окружность'};
const message=(reason:unknown)=>reason instanceof Error?reason.message:String(reason);

export function SurfaceLayer({mode,model,tool,frame,viewportState,onViewportStateChange}:Active){
  const [curve,pick]=useState(0),[branch,choose]=useState(0);
  const [orientation,flip]=useState(false),[ratio,move]=useState(50);
  const [face,setFace]=useState<number|null>(null);
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  const lock=useRef(false),ref=useRef<HTMLElement>(null);
  const body=tool.source?.body,plane=tool.source?.plane;
  const iso=mode==='sketch.isoCurve',whole=mode==='sketch.intersectionCurve';
  const [entity]=model.entities.slice(curve);
  const selected:Entity|undefined=iso?undefined:entity;
  const info=useMemo(()=>{
    try{
      if(!body||!plane)throw Error('Для построения необходимо тело');
      return {faces:facesOf(body)};
    }catch(reason){return {warning:message(reason)};}
  },[body,plane]);
  const faces=info.faces??[];
  const camera=useCameraPresentation();
  const px=sketchLocalPerPixel(camera,frame.width/Math.min(ref.current?.parentElement?.clientWidth||700,ref.current?.parentElement?.clientHeight||700));
  const target=face??(whole?-1:Math.max(0,faces.findIndex(f=>f.flat&&
    f.frame.normal.every((x,i)=>Math.abs(x-plane!.normal[i])<1e-5))));
  const plan=useMemo(()=>{
    try{
      if(!plane||info.warning)throw Error(info.warning);
      return {paths:surfacePaths(mode,target<0?faces:faces.slice(target,target+1),plane,selected,ratio/100,orientation)};
    }catch(reason){return {warning:message(reason)};}
  },[plane,info,faces,target,selected,mode,ratio,orientation]);
  const path=plan.paths?.[branch];
  const warning=plan.warning||(path&&path.length>128?'Слишком много узлов. Выберите более простой участок':'');
  const clear=()=>{setError('');choose(0);};
  const mark=(p:P)=>{
    clear();
    if(iso&&plane&&faces[target]){
      const f=faces[target],axis=orientation?0:1;
      const coords=f.triangles.flat().map(q=>onSketch(q,f.frame)[axis]);
      const n=f.frame.normal,denom=dot(n,plane.normal),origin=planeFramePoint(plane,p);
      if(Math.abs(denom)<1e-8){setError('Грань видна с ребра. Укажите положение в процентах');return;}
      const hit=add(origin,scale(plane.normal,dot(n,sub(f.frame.origin,origin))/denom));
      const value=onSketch(hit,f.frame)[axis];
      let lo=Infinity,hi=-Infinity;
      for(const x of coords){lo=Math.min(lo,x);hi=Math.max(hi,x);}
      if(hi-lo>1e-6)move(Math.max(1,Math.min(99,Math.round((value-lo)*100/(hi-lo)))));
      return;
    }
    const hit=nearestSketchEntity(model.entities,p,px*12);
    if(hit)pick(model.entities.findIndex(e=>e.id===hit.entity.id));
    else setError('Укажите отрезок, дугу или окружность');
  };
  const commit=async()=>{
    if(!path||lock.current||warning)return;
    try{lock.current=true;setBusy(true);await tool.commitSpace(mode,titleFor(mode),path);}
    catch(reason){setError(message(reason));}
    finally{lock.current=false;setBusy(false);}
  };
  useLayoutEffect(()=>{tool.confirm.current=commit;return()=>{tool.confirm.current=undefined;};});
  const project=(p:V)=>{const [x,y]=onSketch(p,plane!);return x+','+(-y);};
  const extent=path?.map(p=>p[2]);
  return <>
    <SketchInteractionSurface {...{frame,viewportState,onViewportStateChange}} active committing={busy}
      tool={mode} ariaLabel={titleFor(mode)} onPoint={mark}>
      {target>=0&&faces[target]&&<path fill="#0092c925" stroke="none"
        d={faces[target].triangles.slice(0,3000).map(tri=>'M'+tri.map(project).join(' ')+'Z').join('')}/>}
      {selected&&<Ghost edges={[selected]} stroke="#ff9326"/>}
      {path&&<polyline points={path.map(project).join(' ')} fill="none" stroke="#068bc2" strokeWidth="2" vectorEffect="non-scaling-stroke"/>}
    </SketchInteractionSurface>
    <section ref={ref} className="shape-entry change-entry" data-shape={mode} aria-label={titleFor(mode)}>
      <header><strong>{titleFor(mode)}</strong>
        <button type="button" disabled={!path||busy||!!warning} onClick={()=>void commit()}>ОК → 3D</button>
        <button type="button" aria-label="Отменить построение" disabled={busy} onClick={tool.cancel}>×</button>
      </header>
      <label>Грань
        <select aria-label="Грань" value={target} onChange={e=>{clear();setFace(Number(e.target.value));}}>
          {whole&&<option value={-1}>Все грани</option>}
          {faces.map((f,i)=><option key={i} value={i} disabled={iso&&!f.flat}>{f.title}</option>)}
        </select>
      </label>
      {iso?<div>
        <button type="button" onClick={()=>{clear();flip(!orientation);}}>Ось {orientation?'V':'U'}</button>
        <label>Позиция, %<input type="number" min="1" max="99" value={Number.isFinite(ratio)?ratio:''}
          onChange={e=>{clear();move(e.target.valueAsNumber);}}/></label>
      </div>:<label>Кривая
        <select aria-label="Кривая" value={curve} onChange={e=>{clear();pick(Number(e.target.value));}}>
          {model.entities.map((item,i)=><option key={item.id} value={i}>{names[item.type]} {i+1}</option>)}
        </select>
      </label>}
      {plan.paths&&plan.paths.length>1&&<label>Ветвь
        <select aria-label="Ветвь" value={branch} onChange={e=>{setError('');choose(Number(e.target.value));}}>
          {plan.paths.map((line,i)=><option key={i} value={i}>{i+1} · Z {+line[0][2].toFixed(2)}</option>)}
        </select>
      </label>}
      <small>3D-ломаная по сетке {extent&&extent.length<=128?' · Z '+Math.min(...extent).toFixed(1)+'…'+Math.max(...extent).toFixed(1):''}</small>
      {(error||warning)&&<span role="alert">{error||warning}</span>}
    </section>
  </>;
}
