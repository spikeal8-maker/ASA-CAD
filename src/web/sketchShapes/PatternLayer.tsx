import React,{useLayoutEffect,useMemo,useRef,useState} from 'react';
import {curvePicker} from './CurvePicker';
import {changeGeometry} from '../../application/SketchChangeGeometry';
import type {ChangeInput} from '../../contracts/sketchChanges';
import type {PatternMode,SketchPattern} from '../../contracts/sketchPatterns';
import type {CadSketchEntityId as Id} from '../../contracts/ids';
import type {CadPoint2 as P,CadSketchEntity} from '../../contracts/sketch';
import {SketchInteractionSurface} from '../viewport/SketchInteractionSurface';
import {useCameraPresentation} from '../fusion/sketchLayerPresentation';
import {sketchLocalPerPixel} from '../fusion/sketchVisualGeometry';
import {CurveGhost} from './CurveGhost';
import {titleFor} from './ShapeForm';
import type {Props} from './ShapeLayer';
import type {ShapeTool} from './ShapeTool';

type Options=Props & {mode:PatternMode;tool:ShapeTool;model:NonNullable<Props['model']>};
type Remove='delete'|'detach';
const fmt=(p:SketchPattern)=>p.mode==='sketch.patternGrid'?p.values.cols+' × '+p.values.rows:
  p.values.count+' поз. · '+p.values.angle+'°';
const fields:Record<PatternMode,string[][]>={
  'sketch.patternGrid':[['cols','Столбцы'],['rows','Строки'],['dx','Шаг X'],['dy','Шаг Y']],
  'sketch.patternCircle':[['count','Число'],['angle','Угол, °']],
};
function defaults(mode:PatternMode):Record<string,number>{
  return mode==='sketch.patternGrid'?{cols:3,rows:2,dx:15,dy:15}:{count:4,angle:360};
}

export function PatternLayer({mode,model,tool,snapPoint,frame,viewportState,onViewportStateChange}:Options){
  const [id,choose]=useState('');
  const [sources,select]=useState<Id[]>([]);
  const [anchor,setAnchor]=useState<P>([0,0]),[placing,place]=useState(false);
  const [values,set]=useState(()=>defaults(mode));
  const [hover,mark]=useState<CadSketchEntity|null>(null);
  const [remove,ask]=useState<Remove>(),[error,warn]=useState('');
  const [busy,lock]=useState(false),pending=useRef(false);
  const panel=useRef<HTMLElement>(null);
  const camera=useCameraPresentation();
  const px=sketchLocalPerPixel(camera,frame.width/Math.min(panel.current?.parentElement?.clientWidth||700,
    panel.current?.parentElement?.clientHeight||700));
  const circle=mode==='sketch.patternCircle';
  const available=tool.patterns.filter(p=>p.mode===mode);
  const current=available.find(p=>p.id===id);
  const choices=useMemo(()=>{
    const blocked=new Set(current?.copies);
    return model.entities.filter(e=>!blocked.has(e.id));
  },[model.entities,current]);
  const picker=useMemo(()=>curvePicker(choices,model.spans),[choices,model.spans]);
  const input:ChangeInput={mode,sketchId:model.sketchId,values,anchor,entityIds:sources,picks:[],copy:true,
    patternId:id||undefined,patternAction:remove??(id?'edit':undefined)};
  const preview=useMemo(()=>{
    if(remove||!sources.length)return;
    try{return {edges:changeGeometry(input,model.entities).added};}
    catch(e){return {message:e instanceof Error?e.message:String(e)};}
  },[remove,sources,anchor,values,mode,model.entities]);
  const blocked=busy||placing||(!remove&&!preview?.edges);
  const clear=()=>{warn('');mark(null);ask(undefined);};
  const open=(p?:SketchPattern)=>{
    clear();place(false);choose(p?.id??'');select(p?.sources??[]);set(p?.values??defaults(mode));setAnchor(p?.anchor??[0,0]);
  };
  const pick=(point:P)=>{
    clear();
    if(placing){place(false);setAnchor(snapPoint?.(point)??point);return;}
    const match=picker.nearest(point,px*12);
    if(!match){warn('Укажите исходную кривую на эскизе');return;}
    const group=picker.ids(match.entity.id);
    select(old=>old.includes(match.entity.id)?old.filter(k=>!group.includes(k)):[...old,...group]);
  };
  const commit=async()=>{
    if(blocked||pending.current)return;
    try{pending.current=true;lock(true);await tool.commit(input);}
    catch(e){warn(e instanceof Error?e.message:String(e));}
    finally{pending.current=false;lock(false);}
  };
  useLayoutEffect(()=>{tool.confirm.current=commit;return()=>{tool.confirm.current=undefined;};});
  const toggle=()=>{
    clear();
    const copies=new Set(tool.patterns.flatMap(p=>p.copies));
    select(sources.length?[]:choices.filter(e=>!copies.has(e.id)).map(e=>e.id));
  };
  const num=(label:string,v:number,change:(n:number)=>void)=>
    <label key={label}>{label}<input type="number" step="any" aria-label={label}
      value={Number.isFinite(v)?v:''} onChange={e=>{clear();change(e.currentTarget.valueAsNumber);}}/></label>;
  return <>
    <SketchInteractionSurface {...{frame,viewportState,onViewportStateChange}} active committing={busy}
      tool={mode} ariaLabel={titleFor(mode)} onPoint={pick}
      onPointMove={p=>mark(placing?null:picker.nearest(p,px*12)?.entity??null)}>
      <CurveGhost picker={picker} ids={sources} stroke="#ff9326"/>
      {hover&&<CurveGhost picker={picker} ids={picker.ids(hover.id)} stroke="#cc6a0a"/>}
      {preview?.edges&&<CurveGhost picker={picker} ids={sources} edges={preview.edges}/>}
      {circle&&anchor.every(Number.isFinite)&&<circle cx={anchor[0]} cy={-anchor[1]} r={px*4} fill="#0477aa"/>}
    </SketchInteractionSurface>
    <section ref={panel} className="shape-entry change-entry pattern-entry" data-shape={mode} aria-label={titleFor(mode)}
      onKeyDown={e=>{
        if(e.key==='Escape'){e.stopPropagation();if(remove)ask(undefined);else tool.cancel();}
        if(e.key==='Enter'&&e.target instanceof HTMLInputElement){e.preventDefault();e.stopPropagation();void commit();}
      }}>
      <header>
        <strong>{titleFor(mode)}</strong>
        <button type="button" disabled={blocked} onClick={()=>void commit()}>
          {remove==='delete'?'Удалить':remove?'Разорвать':id?'Применить':'ОК'}
        </button>
        <button type="button" aria-label="Отменить построение" disabled={busy} onClick={tool.cancel}>×</button>
      </header>
      {!!available.length&&<select value={id} disabled={busy} aria-label="Массив эскиза"
        onChange={e=>open(available.find(p=>p.id===e.target.value))}>
        <option value="">＋ Новый массив</option>
        {available.map((p,i)=><option key={p.id} value={p.id}>Массив {i+1} · {fmt(p)}</option>)}
      </select>}
      {remove?<div>
        <small>{remove==='delete'?'Удалить копии, оставив исходные кривые?':'Сделать все копии независимыми?'}</small>
        <button type="button" onClick={()=>ask(undefined)}>Назад</button>
      </div>:<>
        <div><small>{placing?'Укажите центр на поле':'Исходных кривых · '+picker.count(sources)}</small>
          <button type="button" onClick={toggle}>{sources.length?'Снять':'Все'}</button>
        </div>
        <div className="changes">
          {fields[mode].map(([key,label])=>num(label,values[key],v=>set({...values,[key]:v})))}
          {circle&&num('Центр X',anchor[0],x=>setAnchor([x,anchor[1]]))}
          {circle&&num('Центр Y',anchor[1],y=>setAnchor([anchor[0],y]))}
        </div>
        {circle&&<div>
          <button type="button" aria-pressed={placing} onClick={()=>place(!placing)}>Центр на поле</button>
          {values.count>1&&Number.isFinite(values.angle)&&<small>Шаг {+(values.angle/
            (Math.abs(values.angle)===360?values.count:values.count-1)).toFixed(3)}°</small>}
        </div>}
        {current&&<div>
          <button type="button" onClick={()=>{clear();place(false);ask('detach');}}>Разорвать связь</button>
          <button type="button" onClick={()=>{clear();place(false);ask('delete');}}>Удалить массив</button>
        </div>}
      </>}
      {(error||preview?.message)&&<span role="alert">{error||preview?.message}</span>}
    </section>
  </>;
}
