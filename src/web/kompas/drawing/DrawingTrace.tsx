import {useLayoutEffect,useRef,useState} from 'react';
import {construct,type CanvasTrace} from '../../../contracts/construction';
import {baseLayer} from '../../../contracts/draftLayers';
import {validateGeometry,type DraftGeometry,type Point} from '../../../contracts/drafting';
import {ImageField} from '../../construction/ImageField';
import {TraceEditor} from '../../construction/TraceEditor';
import type {DraftController} from './useDraftCommands';
import {delta,fmt,translated} from './geometry';
import {paperSize} from './SheetFrame';

/** Reuse the calibrated image frame, then place the vector in model mm.
 * The sheet scale belongs to DraftCanvas. Neither pixels nor paper scale
 * enter the document or any of its undo frames. */
function contour(change:CanvasTrace){
  if(change.smooth)throw Error('Для обводки на листе выберите ломаную.');
  const [a,b,,d]=construct('canvas',change.values).image!.corners;
  const path=change.points.map(([u,v]):Point=>[
    a[0]+u*(b[0]-a[0])+v*(d[0]-a[0]),a[1]+u*(b[1]-a[1])+v*(d[1]-a[1]),
  ]);
  if(change.closed)path.push(path[0]);
  const shape:DraftGeometry={type:'polyline',style:'main',points:path};
  validateGeometry(shape);
  const x=path.map(p=>p[0]),y=path.map(p=>p[1]);
  const left=Math.min(...x),bottom=Math.min(...y);
  const width=Math.max(...x)-left,height=Math.max(...y)-bottom;
  const anchor:Point=change.closed?[left+width/2,bottom+height/2]:path[0];
  const hint='Укажите '+(change.closed?'центр контура':'первую точку')+' · '+fmt(width)+' × '+fmt(height)+' мм';
  return {shape,anchor,hint};
}

type Placement=ReturnType<typeof contour>;
type Props={place(path:Placement):void;cancel():void};

function ImageReader({place,cancel}:Props){
  const [raw,set]=useState(['','0 0 0; 0 0 1','100','0','70']);
  const [busy,lock]=useState(false),[error,warn]=useState(''),[editing,edit]=useState(false);
  const ref=useRef<HTMLDialogElement>(null);
  useLayoutEffect(()=>{
    if(editing)return;
    const node=ref.current!;node.showModal();return ()=>node.close();
  },[editing]);
  if(editing)return <TraceEditor drawing {...{busy,error,raw}} name="Рисунок"
    back={values=>{if(!values)return cancel();set(values);edit(false);warn('');}}
    commit={async change=>{try{place(contour(change));}catch(e){warn((e as Error).message);}}}/>;
  return <dialog ref={ref} className="kd-stamp-dialog kd-file" aria-label="Обвести рисунок"
    onCancel={e=>{e.preventDefault();if(!busy)cancel();}}>
    <header><strong>Обвести рисунок</strong><button disabled={busy} onClick={cancel} aria-label="Закрыть">×</button></header>
    <p>Рисунок виден только при обводке. На листе останется редактируемая ломаная.</p>
    <div style={{paddingInline:18}}>
      <ImageField {...{busy,lock,warn}} value={raw[0]} update={v=>set([v,...raw.slice(1)])}/>
    </div>
    <label>Ширина рисунка, мм<input type="number" step="any" min=".001" max="100000" inputMode="decimal"
      disabled={busy} value={raw[2]} onChange={e=>set(raw.map((v,i)=>i===2?e.target.value:v))}/></label>
    {error&&<p role="alert">{error}</p>}
    <footer><button disabled={busy} onClick={cancel}>Отмена</button>
      <button className="kd-accept" disabled={busy||!!error||!raw[0]||!(+raw[2]>=.001&&+raw[2]<=1e5)}
        onClick={()=>edit(true)}>Обвести</button></footer>
  </dialog>;
}

export function useDrawingTrace(base:DraftController,prepare:(action:()=>void)=>Promise<void>,collapse:()=>void){
  const [open,show]=useState(false),[path,set]=useState<Placement>();
  const saving=useRef(false);
  const active=base.mode==='traceImage'&&!!path;
  const command={checked:active,execute:()=>prepare(()=>show(true))};
  const dialog=open&&<ImageReader cancel={()=>show(false)} place={p=>{
    set(p);show(false);base.start('traceImage');collapse();
  }}/>;
  if(!active)return {command,dialog,c:base};
  const {width,height,scale}=paperSize(base.sheet);
  const center:Point=[width/scale/2,height/scale/2];
  const preview=(p:Point=center):DraftGeometry=>({
    ...translated(path.shape,delta(path.anchor,p)),style:base.style,
    ...base.layer!==baseLayer&&{layer:base.layer},
  });
  const c:DraftController={...base,preview,hint:path.hint,pick:p=>{
    if(saving.current)return;
    saving.current=true;
    void base.commit(preview(p)).catch(e=>base.warn((e as Error).message)).finally(()=>{saving.current=false;});
  }};
  return {command,dialog,c};
}
