import {useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {rasterSize} from '../../contracts/construction/images';
import type {CanvasTrace,Construction} from '../../contracts/construction';
import type {CadPoint2 as P} from '../../contracts/sketch';
import type {CadSketchId} from '../../contracts/ids';
import {TraceStage} from './TraceStage';
import {outline,readPixels} from './traceOutline';
import {initialPose,calibrate,traceValues,type TraceMode} from './TracePose';
import {useEditorMode} from '../EditorMode';
import './trace.css';

type Props={
  drawing?:boolean;raw:string[];name:string;selected?:Construction;sketchId?:CadSketchId;
  busy:boolean;error:string;back(values?:string[]):void;commit(change:CanvasTrace):Promise<void>;
};
const modes=[['draw','По точкам'],['region','По цвету'],['calibrate','Масштаб'],['position','Положение'],['pan','Сдвиг вида']] as const;
const tips={
  draw:'Ставьте и двигайте точки. Нажмите первую, чтобы замкнуть контур.',
  region:'Нажмите внутри однотонной области. Обводится внешняя граница.',
  calibrate:'Укажите две точки на рисунке и введите расстояние между ними.',
  position:'Тяните рисунок для переноса, квадрат для размера, круг для поворота.',
  pan:'Перетаскивайте поле. Колесо мыши меняет масштаб вида.'
};
const pretty=(n:number)=>String(+n.toFixed(5));

export function TraceEditor({drawing,raw,name,selected,sketchId,busy,error,back,commit}:Props){
  const [pose,place]=useState(()=>initialPose(raw)),[anchor,fit]=useState(pose);
  const [mode,choose]=useState<TraceMode>('draw'),[problem,warn]=useState('');
  const [points,draw]=useState<P[]>([]),[marks,mark]=useState<P[]>([]);
  const [closed,close]=useState(false),[smooth,curve]=useState(false);
  const [distance,measure]=useState(''),[tolerance,tune]=useState(32);
  const asa=useEditorMode()==='vassalite';
  const [height,raise]=useState(asa&&!drawing&&!sketchId?'5':'');
  const dialog=useRef<HTMLDialogElement>(null),pixels=useRef<Uint8ClampedArray|null>(null);
  const [working,work]=useState(false);
  const [w,h]=rasterSize(raw[0]),aspect=h/w;
  const disabled=busy||working;
  useLayoutEffect(()=>{
    const d=dialog.current!;d.showModal();return ()=>d.close();
  },[]);
  const values=traceValues(raw,pose);
  const valid=points.length>=(smooth||closed?3:2)&&(!smooth||points.length<=63);
  const solid=!!height&&closed&&!sketchId;
  const message=problem||error||(smooth&&points.length>63?'Для сплайна нужно не больше 63 точек.':'');
  function calibrateNow(){
    try{
      const p=calibrate(pose,marks,aspect,Number(distance));
      place(p);fit(p);mark([]);warn('');choose('draw');
    }catch(e){warn((e as Error).message);}
  }
  async function add(p:P){
    warn('');
    if(mode==='calibrate')return mark(marks.length===2?[p]:[...marks,p]);
    if(mode==='region'){
      work(true);
      try{
        const data=pixels.current??=await readPixels(raw[0]);
        const path=outline(data,w,h,p,tolerance);
        draw(path);curve(false);close(true);choose('draw');
      }catch(e){warn((e as Error).message);}finally{work(false);}
    }else if(points.length<255){
      draw([...points,p]);
    }else warn('В одном контуре не больше 255 точек');
  }
  function undo(){
    if(mode==='calibrate')mark(marks.slice(0,-1));
    else{draw(points.slice(0,-1));if(points.length<=3)close(false);}
    warn('');
  }
  return createPortal(<dialog ref={dialog} className="trace-panel" aria-label="Обводка рисунка"
    onCancel={e=>{e.preventDefault();e.stopPropagation();if(!disabled)back();}}
    onKeyDown={e=>{
      e.stopPropagation();
      if(e.target instanceof HTMLInputElement||disabled)return;
      if(e.key==='Backspace'||(e.ctrlKey||e.metaKey)&&e.code==='KeyZ'){e.preventDefault();undo();}
    }}>
    <header><strong>Обводка рисунка</strong><span>{pretty(pose.width)} × {pretty(pose.width*aspect)} мм</span>
      <button disabled={disabled} onClick={()=>back()} aria-label="Закрыть обводку">×</button></header>
    <div className="trace-body">
      <div className="trace-tabs">{modes.map(([key,title])=>
        <button key={key} aria-pressed={mode===key} disabled={disabled} onClick={()=>{choose(key);warn('');}}>{title}</button>)}</div>
      <TraceStage key={JSON.stringify(anchor)} {...{aspect,anchor,mode,pose,smooth,closed,points,marks,add,place,disabled}}
        href={raw[0]} closeLoop={()=>close(true)}
        move={(i,p)=>mode==='calibrate'?mark(marks.map((v,k)=>k===i?p:v)):draw(points.map((v,k)=>k===i?p:v))}/>
      <div className="trace-status" role={message?'alert':'status'}>{message||tips[mode]}</div>
      <fieldset disabled={disabled}>
        {mode==='calibrate'?<div className="trace-row">
          <label>Длина, мм<input type="number" min=".001" step="any" inputMode="decimal" value={distance}
            onChange={e=>measure(e.target.value)}/></label>
          <button onClick={calibrateNow} disabled={marks.length!==2||!(+distance>0)}>Калибровать</button>
          <button onClick={()=>mark([])}>Сбросить</button>
        </div>:mode==='position'?<div className="trace-row">
          <label>Ширина, мм<input type="number" step="any" min=".001" inputMode="decimal" key={'w'+pose.width}
            defaultValue={pretty(pose.width)} onBlur={e=>{const width=+e.target.value;
              if(width>0&&width<=1e5){place({...pose,width});fit({...pose,width});}else e.target.value=pretty(pose.width);}}/></label>
          <label>Поворот, °<input type="number" step="any" key={'a'+pose.angle} defaultValue={pretty(pose.angle)}
            onBlur={e=>{if(e.target.value)place({...pose,angle:+e.target.value%360});else e.target.value=pretty(pose.angle);}}/></label>
          <label>Видимость<input aria-label="Непрозрачность" type="range" min="1" max="100" value={pose.opacity}
            onChange={e=>place({...pose,opacity:+e.target.value})}/></label>
        </div>:mode==='region'?<div className="trace-row">
          <label>Допуск цвета · {tolerance}<input type="range" min={0} max={160} value={tolerance}
            onChange={e=>tune(+e.target.value)}/></label>
          {!!points.length&&<span>Заменит текущий контур</span>}
        </div>:<div className="trace-row">
          <span data-point-count={points.length}>Точек · {points.length}</span>
          <button disabled={!points.length} onClick={undo}>Назад</button>
          <button disabled={!points.length} onClick={()=>{draw([]);close(false);warn('');}}>Очистить</button>
          {!drawing&&<label><input type="checkbox" checked={smooth} onChange={e=>curve(e.target.checked)}/>Сплайн</label>}
          <label><input type="checkbox" checked={closed} disabled={points.length<3}
            onChange={e=>close(e.target.checked)}/>Замкнуть</label>
        </div>}
      </fieldset>
    </div>
    <footer>
      {points.length===0?<button onClick={()=>back(values)} disabled={disabled}>К параметрам</button>:
        !drawing&&!sketchId&&closed?<label>Высота, мм<input type="number" step="any" inputMode="decimal" value={height} min=".001"
          placeholder="Эскиз" disabled={disabled} onChange={e=>raise(e.target.value)}/></label>:<span>{drawing?'Ломаная':'Эскиз'}</span>}
      <button className="trace-apply" disabled={disabled||!valid||solid&&!(+height>0)||mode==='calibrate'&&!!marks.length}
        onClick={()=>void commit({op:'trace',points,smooth,closed,values,name,id:selected?.id,sketchId,
          ...(solid&&{height:+height})})}>{busy?'Построение…':drawing?'На лист':solid?'Выдавить':sketchId?'Добавить в эскиз':'Создать эскиз'}</button>
    </footer>
  </dialog>,document.body);
}
