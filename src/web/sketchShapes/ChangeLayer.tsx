import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { changeGeometry } from '../../application/SketchChangeGeometry';
import { curvePicker } from './CurvePicker';
import { CurveGhost } from './CurveGhost';
import type { Edge } from '../../application/SketchShapeMath';
import { addsRelation, twoLines, type ChangeInput, type SketchChange } from '../../contracts/sketchChanges';
import type { CadPoint2 as P, CadSketchEntity as Entity } from '../../contracts/sketch';
import { SketchInteractionSurface } from '../viewport/SketchInteractionSurface';
import { useCameraPresentation } from '../fusion/sketchLayerPresentation';
import { sketchLocalPerPixel } from '../fusion/sketchVisualGeometry';
import type { ShapeTool } from './ShapeTool';
import { titleFor } from './ShapeForm';
import type { Props } from './ShapeLayer';
import { Ghost } from './ShapeGhost';
import { isPatternMode, type PatternMode } from '../../contracts/sketchPatterns';
import { PatternLayer } from './PatternLayer';

type ToolProps=Props & { mode:SketchChange; tool:ShapeTool; model:NonNullable<Props['model']> };
const fields:Record<Exclude<SketchChange,PatternMode>,[string,string,number][]> = {
  'constraint.smooth':[],
  'sketch.axisMark':[['over','Выход',2]], 'sketch.virtualCorner':[['over','Выход',2]],
  'sketch.stretch':[['w','Ширина',20],['h','Высота',20],['x','ΔX',5],['y','ΔY',0]],
  'sketch.toSpline':[['segments','Отрезки',48]],'sketch.rotate':[['angle','Угол, °',45]],
  'sketch.autoDimensions':[], 'sketch.autoDatum':[], 'sketch.autoFinish':[],
  'constraint.collinear':[], 'constraint.midpoint':[], 'constraint.polygon':[], 'sketch.blend':[],
  'sketch.chamfer':[['d','Отступ',2]],
  'sketch.chamfer2':[['d','Отступ 1',2],['d2','Отступ 2',3]],
  'sketch.chamferAngle':[['d','Отступ',2],['angle','Угол, °',45]],
  'sketch.split':[],
  'sketch.move':[['x','ΔX',10],['y','ΔY',0]],
  'sketch.scale':[['scale','Масштаб',2]],
  'sketch.mirror':[],
};

export function ChangeLayer({mode,...props}:ToolProps){
  return isPatternMode(mode)?<PatternLayer {...props} mode={mode}/>:<BasicChange {...props} mode={mode}/>;
}
function BasicChange({mode,model,tool,snapPoint,frame,viewportState,onViewportStateChange}:
  ToolProps & {mode:Exclude<SketchChange,PatternMode>}){
  const [values,set]=useState<Record<string,number>>(()=>Object.fromEntries(fields[mode].map(([k,,v])=>[k,v])));
  const smooth=mode==='constraint.smooth';
  const auto=mode.startsWith('sketch.auto'),pair=twoLines(mode)||smooth,polygon=mode==='constraint.polygon';
  const datum=mode==='sketch.autoDatum',stretch=mode==='sketch.stretch',spline=mode==='sketch.toSpline';
  const transform=['sketch.move','sketch.rotate','sketch.scale','sketch.mirror'].includes(mode);
  const choices=useMemo(()=>model.entities.filter(e=>smooth?e.type==='arc':e.type==='line'?
    !((addsRelation(mode)||spline)&&e.data.construction):!pair&&!polygon&&!spline&&!stretch),[model.entities,mode]);
  const picker=useMemo(()=>curvePicker(choices,transform?model.spans:undefined),[choices,transform,model.spans]);
  const all=()=>{
    const copies=new Set(tool.patterns.flatMap(p=>p.copies));
    return choices.filter(entity=>!copies.has(entity.id)).map(entity=>({entity,point:[0,0] as P}));
  };
  const [chosen,select]=useState<{entity:Entity;point:P}[]>(()=>auto||stretch?all():[]);
  const [anchor,setAnchor]=useState<P>([0,0]),[placing,place]=useState(false);
  const [copy,setCopy]=useState(false),[error,setError]=useState('');
  const [busy,setBusy]=useState(false),lock=useRef(false);
  const [hover,setHover]=useState<Entity|null>(null);
  const ref=useRef<HTMLElement>(null);
  const camera=useCameraPresentation();
  const px=sketchLocalPerPixel(camera,frame.width/Math.min(ref.current?.parentElement?.clientWidth||700,ref.current?.parentElement?.clientHeight||700));
  const split=mode==='sketch.split', mirror=mode==='sketch.mirror';
  const pivot=mode==='sketch.scale'||datum||mode==='sketch.rotate'||stretch;
  const multiple=!split&&!pair;
  const nearest=(p:P)=>picker.nearest(p,px*12);
  const clear=()=>{setError('');setHover(null);};
  const pick=(p:P)=>{
    clear();
    if(placing){setAnchor(snapPoint?.(p)??p);place(false);return;}
    const pick=nearest(p);
    if(!pick){setError(smooth?'Укажите дугу':pair?'Укажите отрезок':'Укажите кривую');return;}
    const {entity,point}=pick;
    const ids=picker.ids(entity.id);
    select(old=>old.some(o=>o.entity.id===entity.id)
      ? old.filter(o=>!ids.includes(o.entity.id))
      : [...(split||pair&&old.length===2?[]:old),...ids.map(id=>({entity:picker.entities.get(id)!,point}))]);
  };
  const prepare=(list:typeof chosen):ChangeInput=>({
    mode,sketchId:model.sketchId,values,copy,anchor,
    entityIds:list.map(o=>o.entity.id),picks:list.map(o=>o.point),
  });
  const selected=chosen.map(o=>o.entity.id);
  const count=picker.count(selected);
  let preview:Edge[]=[],warning='';
  const complete=count>=(polygon?3:pair||mirror||spline?2:1);
  if(complete&&mirror&&picker.members.has(selected.at(-1)!))warning='Последним выберите прямой отрезок оси';
  else if(complete&&!addsRelation(mode)){
    try{
      const plan=changeGeometry(prepare(chosen),model.entities);
      preview=[...plan.updated,...plan.added];
    }catch (reason){warning=reason instanceof Error?reason.message:String(reason);}
  }
  const commit=async()=>{
    if(!complete||warning||lock.current||placing)return;
    try{lock.current=true;setBusy(true);await tool.commit(prepare(chosen));}
    catch(reason){setError(reason instanceof Error?reason.message:String(reason));}
    finally{lock.current=false;setBusy(false);}
  };
  useLayoutEffect(()=>{tool.confirm.current=commit;return()=>{tool.confirm.current=undefined;};});
  const hint=placing?(datum?'Укажите базу на поле':'Укажите центр на поле'):
    mode==='constraint.midpoint'?'Укажите конец, затем отрезок для середины':
    smooth?'G2 · укажите концы двух дуг':
    mode==='sketch.axisMark'?'Дуга, окружность или две параллели':
    stretch?'Сдвиг вершин в рамке':spline?'Открытая ломаная → сплайн из отрезков':
    mode==='sketch.blend'?'Укажите концы двух отрезков':
    polygon?'Укажите стороны одного выпуклого контура':
    datum?'База → начало первого отрезка':
    auto?'Направления осей и размеры':pair?'Укажите два отрезка':mirror?'Последний отрезок — ось':
    split?'Выберите кривую с пересечением':'Выберите объекты на поле';
  return <>
    <SketchInteractionSurface {...{frame,viewportState,onViewportStateChange}} active committing={busy}
      tool={mode} ariaLabel={titleFor(mode)} onPointMove={p=>setHover(placing?null:nearest(p)?.entity??null)} onPoint={pick}>
      <CurveGhost picker={picker} ids={selected} stroke="#ff9326"/>
      {hover&&<CurveGhost picker={picker} ids={picker.ids(hover.id)} stroke="#cc6a0a"/>}
      {transform?<CurveGhost picker={picker} ids={selected} edges={preview} mirror={mirror}/>:<Ghost edges={preview}/>}
      {stretch&&values.w>0&&values.h>0&&<rect x={anchor[0]-values.w/2} y={-anchor[1]-values.h/2}
        width={values.w} height={values.h} fill="#0477aa12" stroke="#0477aa" strokeDasharray="4 3" vectorEffect="non-scaling-stroke"/>}
      {pivot&&<circle cx={anchor[0]} cy={-anchor[1]} r={px*4} fill="#0477aa"/>}
    </SketchInteractionSurface>
    <section ref={ref} className="shape-entry change-entry" data-shape={mode} aria-label={titleFor(mode)}
      onKeyDown={e=>{
        if(e.key==='Escape'){e.stopPropagation();tool.cancel();}
        if(e.key==='Enter'&&e.target instanceof HTMLInputElement){e.preventDefault();e.stopPropagation();void commit();}
      }}>
      <header><strong>{titleFor(mode)}</strong>
        <button type="button" disabled={!complete||!!warning||busy||placing} onClick={()=>void commit()}>ОК</button>
        <button type="button" aria-label="Отменить построение" disabled={busy} onClick={tool.cancel}>×</button>
      </header>
      <div>
        <small>{hint} · {count}</small>
        {multiple&&!mirror&&<button type="button" onClick={()=>{
          clear();select(chosen.length?[]:all());
        }}>{chosen.length?'Снять':'Все'}</button>}
      </div>
      {!!fields[mode].length&&<div className="changes">
        {fields[mode].map(([k,label])=><label key={k}>{label}
          <input type="number" step="any" aria-label={label} value={Number.isFinite(values[k])?values[k]:''}
            onChange={e=>{clear();set({...values,[k]:e.target.valueAsNumber});}}/>
        </label>)}
      </div>}
      {(pivot||mode==='sketch.move')&&<div>
        {pivot&&<button type="button" aria-pressed={placing} onClick={()=>place(!placing)}>
          {datum?'База':'Центр'} ({+anchor[0].toFixed(1)}, {+anchor[1].toFixed(1)})
        </button>}
        {(mode==='sketch.move'||mode==='sketch.scale'||mode==='sketch.rotate')&&<label>
          <input type="checkbox" checked={copy} onChange={e=>{clear();setCopy(e.target.checked);}}/>Копия
        </label>}
      </div>}
      {(error||warning)&&<span role="alert">{error||warning}</span>}
    </section>
  </>;
}
